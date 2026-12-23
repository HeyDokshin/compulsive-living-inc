import type { Color } from 'three'
import type { SceneUniforms } from '../SceneUniforms'
import type { BlockTable } from '../../world/mesher/mesher'
import type { VoxelWorld } from '../../world/VoxelWorld'
import { LAMP_STRIDE, type LampList } from '../lamps'
import { GI_LAMP_RANGE as RANGE, emptyVolume } from './giShader'
import { giSnapshot, volumeTexture } from './giWorld'
import { GiBaker, type GiBox, type GiVolume } from './irradiance'
import { LAMP_SIZE, LampBaker, type LampParams } from './lampField'
import type { GiRequest, GiResponse } from './gi.worker'
// Inlined as a blob so the game also runs from a single HTML file opened via file://.
import GiWorker from './gi.worker?worker&inline'

export interface LampBounceSettings {
  enabled: boolean
  strength: number
  cell: number
  rays: number
  reach: number
  above: number
  /** Seconds a change takes to show. */
  fade: number
  /** A lamp this much brighter or dimmer than it was baked (a share of itself) is baked again. */
  step: number
  decay: number
  boxColor: [number, number, number]
}

/** Seconds between looks at whether the lamps changed, and the world must have been quiet this long. */
const LOOK = 0.25
const QUIET = 0.8
/** Lamps closer than this (blocks) are the same lamp. */
const SAME = 0.25
/** Below this the lamps are as good as out (their common brightness, 0…1). */
const OUT = 0.02
/** A lamp's brightness is followed this slowly (seconds): a flame's flicker bakes as its mean, not anew at every flick. */
const SETTLE = 1.5
/** Steps of a fade (the whole texture is sent to the GPU at each). */
const STEPS = 8

/**
 * The lamps' bounced light, kept up to date in the world being drawn (the island or a room): which
 * lamps shine is compared with what was baked a few times a second, and only what changed is baked
 * again, in a worker; a new bake fades in over the old one. All lamps brightening together at dusk
 * is not a change: the bake is per unit of their common brightness (`gain`).
 */
export class LampBounce {
  /** Bakes asked for so far. */
  bakes = 0
  /** Coloured surfaces plugins tell about (walls and floors that are not blocks), in world blocks. */
  private readonly surfaces = new Set<GiBox>()
  private worker: Worker | null = null
  private workerTried = false
  private readonly local = new LampBaker()
  private world: VoxelWorld | null = null
  private worldKey = NaN
  private worldDirtyAt = -1
  private worldSent = false
  private surfacesDirty = false
  private nextId = 1
  private waiting = 0
  private now = 0
  private lookAt = 0
  /** This frame's lamps as told (world blocks, brightness included), and the last frame's count. */
  private frame = new Float32Array(16 * LAMP_SIZE)
  private frameCount = 0
  /** Lamps as last baked (blocks from the world's corner, per unit of gain). */
  private baked = new Float32Array(16 * LAMP_SIZE)
  private bakedCount = 0
  /** This frame's lamps from the world's corner, per unit of gain, their brightness settled; the last frame's to settle from. */
  private current = new Float32Array(16 * LAMP_SIZE)
  private currentCount = 0
  private last = new Float32Array(16 * LAMP_SIZE)
  private dirty = new Float32Array(16 * 4)
  /** The fade: from what was shown to the new bake. */
  private from: Uint8Array | null = null
  private to: Uint8Array | null = null
  private fading = 1
  private step = STEPS
  private lit = false

  constructor(
    private readonly uniforms: SceneUniforms,
    private readonly table: () => BlockTable,
    /** Things that stop light (houses, rocks, furniture…), in world blocks. */
    private readonly boxes: () => GiBox[],
  ) {}

  /** A coloured surface that is not made of blocks (a room's wall, its floor) sends lamp light back; returns how to take it away. */
  reflect(box: Omit<GiBox, 'color'>, color: Color): () => void {
    const b: GiBox = { ...box, color: [color.r, color.g, color.b] }
    this.surfaces.add(b)
    this.surfacesDirty = true
    return () => {
      if (this.surfaces.delete(b)) this.surfacesDirty = true
    }
  }

  /** Light-blocking things came or went. */
  boxesChanged(): void {
    this.surfacesDirty = true
  }

  /** Another world is drawn from now on: nothing of the last one's light stays. */
  use(world: VoxelWorld): void {
    if (world === this.world) return
    this.world = world
    this.worldSent = false
    this.worldKey = NaN
    this.worldDirtyAt = -1
    this.bakedCount = 0
    this.currentCount = 0
    this.waiting = 0
    this.from = this.to = null
    this.fading = 1
    this.lit = false
    const u = this.uniforms.gi
    u.uGILamps.value.dispose()
    u.uGILamps.value = emptyVolume(0)
    u.uGILampsOn.value = 0
  }

  /** The lamps that shine this frame (before the list is cleared), `scale` × their brightness. */
  collect(list: LampList, scale: number): void {
    const n = list.count
    if (n * LAMP_SIZE > this.frame.length) this.frame = new Float32Array(n * 2 * LAMP_SIZE)
    const d = list.data
    const f = this.frame
    for (let i = 0; i < n; i++) {
      const o = i * LAMP_STRIDE
      const t = i * LAMP_SIZE
      const k = d[o + 6]! * scale
      f[t] = d[o]!
      f[t + 1] = d[o + 1]!
      f[t + 2] = d[o + 2]!
      f[t + 3] = d[o + 3]! * k
      f[t + 4] = d[o + 4]! * k
      f[t + 5] = d[o + 5]! * k
      f[t + 6] = d[o + 7]!
    }
    this.frameCount = n
  }

  /** Every frame: `gain` is how bright the lamps are as a whole now (0…1: dusk outdoors; 1 in a room). */
  update(dt: number, world: VoxelWorld, gain: number, s: LampBounceSettings): void {
    this.use(world)
    if (Number.isFinite(dt)) this.now += dt
    const u = this.uniforms.gi
    this.fade(dt, s.fade)
    const count = this.frameCount
    this.frameCount = 0
    u.uGILampsGain.value = gain * s.strength * RANGE
    u.uGILampsOn.value = s.enabled && this.lit && gain > OUT ? 1 : 0
    if (!s.enabled || !world.chunks.length) return
    const shining = (this.currentCount = gain > OUT ? this.place(world, count, gain, Number.isFinite(dt) ? dt : 0) : 0)
    if (this.waiting || this.now < this.lookAt) return
    this.lookAt = this.now + LOOK
    // with no lamp on and none baked there is nothing to keep up
    if (!shining && !this.bakedCount) return
    let key = (world.sizeX * 4099 + world.sizeZ * 131 + world.height) * 1031 + this.table().kind.length
    for (const c of world.chunks) key = (key * 31 + c.version) | 0
    if (key !== this.worldKey || this.surfacesDirty) {
      if (this.worldSent && this.worldDirtyAt < 0) this.worldDirtyAt = this.now
      this.worldKey = key
      this.surfacesDirty = false
    }
    const worldDue = !this.worldSent || (this.worldDirtyAt >= 0 && this.now - this.worldDirtyAt > QUIET)
    const changes = this.changes(shining, s.step)
    if (!worldDue && !changes) return
    this.ensureWorker()
    if (worldDue) {
      this.send({ kind: 'world', world: giSnapshot(world, this.table(), [...this.boxes(), ...this.surfaces], s.boxColor) })
      this.worldSent = true
      this.worldDirtyAt = -1
    }
    if (shining * LAMP_SIZE > this.baked.length) this.baked = new Float32Array(this.current.length)
    this.baked.set(this.current.subarray(0, shining * LAMP_SIZE))
    this.bakedCount = shining
    const params: LampParams = { cell: s.cell, rays: s.rays, reach: s.reach, above: s.above, range: RANGE, decay: s.decay }
    this.bakes++
    this.send({
      kind: 'lamps',
      id: this.nextId++,
      lamps: this.current.slice(0, shining * LAMP_SIZE),
      count: shining,
      dirty: worldDue ? null : this.dirty.slice(0, changes * 4),
      dirtyCount: changes,
      params,
    })
  }

  /**
   * This frame's lamps that reach into the world, from its corner and per unit of gain, into `current`;
   * how many. A lamp that was there the frame before moves its brightness only part of the way.
   */
  private place(w: VoxelWorld, count: number, gain: number, dt: number): number {
    const before = this.currentCount
    const l = this.current
    if (count * LAMP_SIZE > this.last.length) this.last = new Float32Array(count * 2 * LAMP_SIZE)
    const c = this.last
    this.last = l
    this.current = c
    const f = this.frame
    const follow = 1 - Math.exp(-dt / SETTLE)
    let n = 0
    for (let i = 0; i < count; i++) {
      const o = i * LAMP_SIZE
      const x = f[o]! - w.originX
      const z = f[o + 2]! - w.originZ
      const far = f[o + 6]!
      if (x < -far || z < -far || x > w.sizeX + far || z > w.sizeZ + far) continue
      const t = n * LAMP_SIZE
      c[t] = x
      c[t + 1] = f[o + 1]!
      c[t + 2] = z
      c[t + 6] = far
      // the same lamp a frame ago: most often in the same slot
      let was = -1
      if (n < before && here(c, t, l, t)) was = t
      else for (let j = 0; j < before && was < 0; j++) if (here(c, t, l, j * LAMP_SIZE)) was = j * LAMP_SIZE
      for (let ch = 3; ch < 6; ch++) {
        const v = f[o + ch]! / gain
        c[t + ch] = was < 0 ? v : l[was + ch]! + (v - l[was + ch]!) * follow
      }
      n++
    }
    return n
  }

  /** Where the lamps differ from those baked (into `dirty`: x, y, z, reach); how many places. */
  private changes(count: number, step: number): number {
    const c = this.current
    const b = this.baked
    let n = 0
    const mark = (a: Float32Array, o: number) => {
      if ((n + 1) * 4 > this.dirty.length) {
        const grown = new Float32Array(this.dirty.length * 2)
        grown.set(this.dirty)
        this.dirty = grown
      }
      this.dirty.set([a[o]!, a[o + 1]!, a[o + 2]!, a[o + 6]!], n++ * 4)
    }
    for (let i = 0; i < count; i++) if (!same(c, i * LAMP_SIZE, b, this.bakedCount, step)) mark(c, i * LAMP_SIZE)
    for (let i = 0; i < this.bakedCount; i++) if (!same(b, i * LAMP_SIZE, c, count, step)) mark(b, i * LAMP_SIZE)
    return n
  }

  private ensureWorker(): void {
    if (this.workerTried || typeof Worker === 'undefined') return
    this.workerTried = true
    try {
      this.worker = new GiWorker()
      this.worker.onmessage = (e: MessageEvent<GiResponse>) => this.onBaked(e.data)
      this.worker.onerror = (e) => {
        console.error('[gi] lamp worker error', e.message)
        this.worker = null
        this.waiting = 0
        this.worldSent = false
      }
    } catch (e) {
      console.warn('[gi] workers unavailable, baking lamps on the main thread', e)
    }
  }

  private send(m: GiRequest): void {
    if (this.worker) {
      if (m.kind !== 'world') this.waiting = m.id
      this.worker.postMessage(m, m.kind === 'world' ? [m.world.vol.buffer] : [])
      return
    }
    if (m.kind === 'world') this.local.setWorld(new GiBaker(m.world))
    else if (m.kind === 'lamps') this.show(this.local.bake(m.lamps, m.count, m.dirty, m.dirtyCount, m.params))
  }

  private onBaked(r: GiResponse): void {
    if (r.id !== this.waiting) return
    this.waiting = 0
    if (r.error) console.error('[gi]', r.error)
    else if (r.volume) this.show(r.volume)
  }

  /** The new bake fades in over what is shown now. */
  private show(v: GiVolume): void {
    const u = this.uniforms.gi
    const w = this.world
    if (!w) return
    let tex = u.uGILamps.value
    const img = tex.image
    if (img.width !== v.nx || img.height !== v.ny || img.depth !== v.nz) {
      tex.dispose()
      tex = u.uGILamps.value = volumeTexture(v, new Uint8Array(v.data.length))
    }
    this.from = (tex.image.data as Uint8Array).slice()
    this.to = v.data
    this.fading = 0
    this.step = 0
    this.lit = true
    u.uGILampsOrigin.value.set(w.originX + v.origin[0], v.origin[1], w.originZ + v.origin[2])
    u.uGILampsScale.value.set(1 / (v.nx * v.cell[0]), 1 / (v.ny * v.cell[1]), 1 / (v.nz * v.cell[2]))
  }

  /** Move what is shown toward the new bake, a step at a time. */
  private fade(dt: number, seconds: number): void {
    const { from, to } = this
    if (!from || !to) return
    this.fading = seconds > 0 ? Math.min(1, this.fading + dt / seconds) : 1
    const step = this.fading >= 1 ? STEPS : Math.floor(this.fading * STEPS)
    if (step === this.step) return
    this.step = step
    const tex = this.uniforms.gi.uGILamps.value
    const data = tex.image.data as Uint8Array
    const k = step / STEPS
    let any = 0
    for (let i = 0; i < data.length; i++) any |= data[i] = Math.round(from[i]! + (to[i]! - from[i]!) * k)
    tex.needsUpdate = true
    if (step < STEPS) return
    this.from = this.to = null
    // all dark again: nothing to sample
    this.lit = any !== 0
  }

  dispose(): void {
    this.worker?.terminate()
    this.worker = null
    this.uniforms.gi.uGILamps.value.dispose()
  }
}

/** Is the lamp at `o` of `a` the one at `t` of `b`: in the same place, as far-reaching? */
function here(a: Float32Array, o: number, b: Float32Array, t: number): boolean {
  return (
    Math.abs(a[o]! - b[t]!) <= SAME &&
    Math.abs(a[o + 1]! - b[t + 1]!) <= SAME &&
    Math.abs(a[o + 2]! - b[t + 2]!) <= SAME &&
    Math.abs(a[o + 6]! - b[t + 6]!) <= SAME
  )
}

/** Is the lamp at `o` of `a` among the `n` lamps of `b`, as bright within `step`? */
function same(a: Float32Array, o: number, b: Float32Array, n: number, step: number): boolean {
  for (let i = 0; i < n; i++) {
    const t = i * LAMP_SIZE
    if (!here(a, o, b, t)) continue
    let alike = true
    for (let ch = 3; ch < 6; ch++) if (Math.abs(a[o + ch]! - b[t + ch]!) > step * Math.max(a[o + ch]!, b[t + ch]!, 1e-3)) alike = false
    if (alike) return true
  }
  return false
}
