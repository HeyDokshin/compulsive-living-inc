import type { SceneUniforms } from '../SceneUniforms'
import { Data3DTexture, LinearFilter, RGBAFormat, UnsignedByteType, Vector3, type Color } from 'three'
import { GI_RANGE as RANGE } from './giShader'
import type { BlockTable } from '../../world/mesher/mesher'
import type { VoxelWorld } from '../../world/VoxelWorld'
import { GiBaker, type GiBox, type GiParams, type GiVolume, type GiWorld } from './irradiance'
import type { GiRequest, GiResponse } from './gi.worker'
// Inlined as a blob so the game also runs from a single HTML file opened via file://.
import GiWorker from './gi.worker?worker&inline'

export interface GiSettings extends GiParams {
  enabled: boolean
  sky: number
  bounce: number
  bias: number
  sunStep: number
  fade: number
  boxColor: [number, number, number]
}

/**
 * The island's bounced light, kept up to date: baked in a worker when the world or its light-blocking
 * things change (after a short pause, edits come in bursts) and whenever the sun has turned by
 * `sunStep`; each new bake fades in over the last.
 */
export class IrradianceVolume {
  private worker: Worker | null = null
  private workerTried = false
  private baker: GiBaker | null = null
  private nextId = 1
  private waiting = 0
  /** World + boxes as last sent; what changed since. */
  private worldKey = NaN
  private worldDirtyAt = -1
  /** Has the baker been sent a world yet? (a bake asked before that has nothing to light) */
  private worldSent = false
  private boxesDirty = true
  private bakedSun = new Vector3(0, -2, 0)
  private sunNow = new Vector3()
  private fading = 1
  private now = 0
  private baked = false

  constructor(
    private uniforms: SceneUniforms,
    private readonly world: VoxelWorld,
    private readonly table: () => BlockTable,
    /** Things that stop light (houses, rocks…), in world blocks. */
    private readonly boxes: () => GiBox[],
  ) {}

  private ensureWorker(): void {
    if (this.workerTried || typeof Worker === 'undefined') return
    this.workerTried = true
    try {
      this.worker = new GiWorker()
      this.worker.onmessage = (e: MessageEvent<GiResponse>) => this.onBaked(e.data)
      this.worker.onerror = (e) => {
        console.error('[gi] worker error', e.message)
        this.worker = null
        this.waiting = 0
        // bake on the main thread from now on: it needs the world first
        this.worldSent = false
      }
    } catch (e) {
      // some browsers refuse workers on file:// pages: bake on the main thread instead
      console.warn('[gi] workers unavailable, baking on the main thread', e)
    }
  }

  /** Light-blocking things came or went. */
  boxesChanged(): void {
    this.boxesDirty = true
  }

  /** Every frame on the island: keep the bake fresh and fade the new one in. */
  update(dt: number, sunDir: Vector3, s: GiSettings): void {
    if (Number.isFinite(dt)) this.now += dt
    const u = this.uniforms.gi
    u.uGIBias.value = s.bias
    u.uGISky.value = s.sky
    if (this.fading < 1) {
      this.fading = s.fade > 0 ? Math.min(1, this.fading + dt / s.fade) : 1
      u.uGIMix.value = this.fading
    }
    if (!s.enabled || !this.world.chunks.length) return
    this.ensureWorker()
    // the world: chunk versions (an edit bumps its chunk); bake after it has been quiet for a moment
    let key = (this.world.sizeX * 4099 + this.world.sizeZ * 131 + this.world.height) * 1031 + this.table().kind.length
    for (const c of this.world.chunks) key = (key * 31 + c.version) | 0
    if (key !== this.worldKey || this.boxesDirty) {
      if (this.worldDirtyAt < 0) this.worldDirtyAt = this.now
      this.worldKey = key
      this.boxesDirty = false
    }
    this.sunNow.copy(sunDir).normalize()
    if (this.waiting) return
    const worldDue = !this.worldSent || (this.worldDirtyAt >= 0 && (this.now - this.worldDirtyAt > 0.8 || !this.baked))
    const turned = this.sunNow.angleTo(this.bakedSun) > (s.sunStep * Math.PI) / 180
    if (!worldDue && !turned) return
    if (worldDue) {
      this.send({ kind: 'world', world: this.snapshot(s) })
      this.worldSent = true
      this.worldDirtyAt = -1
    }
    this.bakedSun.copy(this.sunNow)
    const params: GiParams = { cell: s.cell, rays: s.rays, reach: s.reach, above: s.above, range: RANGE }
    this.send({ kind: 'bake', id: this.nextId++, sun: [this.sunNow.x, this.sunNow.y, this.sunNow.z], params })
  }

  /** Is there a bake to show? */
  get ready(): boolean {
    return this.baked
  }

  /** What one stored unit of bounce is worth this frame. */
  setSun(color: Color, intensity: number, bounce: number): void {
    this.uniforms.gi.uGISun.value.copy(color).multiplyScalar(intensity * bounce * RANGE)
  }

  private send(m: GiRequest): void {
    if (this.worker) {
      if (m.kind === 'bake') this.waiting = m.id
      this.worker.postMessage(m, m.kind === 'world' ? [m.world.vol.buffer] : [])
      return
    }
    if (m.kind === 'world') this.baker = new GiBaker(m.world)
    else if (this.baker) this.show(this.baker.bake(m.sun, m.params))
  }

  private onBaked(r: GiResponse): void {
    if (r.id !== this.waiting) return
    this.waiting = 0
    if (r.error) console.error('[gi]', r.error)
    else if (r.volume) this.show(r.volume)
  }

  /** The new bake fades in over what is shown now (a fade still running ends at once). */
  private show(v: GiVolume): void {
    const u = this.uniforms.gi
    const shown = u.uGIB.value
    const sameSize = shown.image.width === v.nx && shown.image.height === v.ny && shown.image.depth === v.nz
    if (!this.baked || !sameSize) {
      u.uGIA.value.dispose()
      u.uGIB.value.dispose()
      u.uGIA.value = volumeTexture(v, v.data.slice())
      u.uGIB.value = volumeTexture(v, v.data)
      this.fading = 1
      u.uGIMix.value = 1
    } else {
      // what is shown becomes the base, the other texture takes the new bake and fades in
      const free = u.uGIA.value
      u.uGIA.value = shown
      u.uGIB.value = free
      free.image.data = v.data
      free.needsUpdate = true
      this.fading = 0
      u.uGIMix.value = 0
    }
    u.uGIOrigin.value.set(this.world.originX + v.origin[0], v.origin[1], this.world.originZ + v.origin[2])
    u.uGIScale.value.set(1 / (v.nx * v.cell[0]), 1 / (v.ny * v.cell[1]), 1 / (v.nz * v.cell[2]))
    this.baked = true
  }

  /** The world as the baker needs it: blocks in one array, what is solid, colours, boxes. */
  private snapshot(s: GiSettings): GiWorld {
    const w = this.world
    const sx = w.sizeX
    const sz = w.sizeZ
    const sy = w.height
    const vol = new Uint16Array(sx * sy * sz)
    for (const c of w.chunks) {
      const ox = c.cx * 16
      const oz = c.cz * 16
      for (let y = 0; y < sy; y++)
        for (let z = 0; z < 16; z++) {
          const row = ox + (oz + z) * sx + y * sx * sz
          const src = z * 16 + y * 256
          vol.set(c.data.subarray(src, src + 16), row)
        }
    }
    const t = this.table()
    const n = t.kind.length
    const solid = new Uint8Array(n)
    for (let b = 1; b < n; b++) solid[b] = t.kind[b] !== 0 && !(t.liquid && t.liquid[b] === 1) ? 1 : 0
    const boxes = this.boxes().map((b) => ({ ...b, x0: b.x0 - w.originX, x1: b.x1 - w.originX, z0: b.z0 - w.originZ, z1: b.z1 - w.originZ }))
    return {
      vol,
      sx,
      sy,
      sz,
      solid,
      topColor: t.topColor?.slice() ?? new Float32Array(n * 3).fill(0.5),
      sideColor: t.sideColor?.slice() ?? new Float32Array(n * 3).fill(0.5),
      boxes,
      boxColor: s.boxColor,
    }
  }

  dispose(): void {
    this.worker?.terminate()
    this.worker = null
    if (this.baked) {
      this.uniforms.gi.uGIA.value.dispose()
      this.uniforms.gi.uGIB.value.dispose()
      this.baked = false
    }
  }
}

function volumeTexture(v: GiVolume, data: Uint8Array): Data3DTexture {
  const t = new Data3DTexture(data, v.nx, v.ny, v.nz)
  t.format = RGBAFormat
  t.type = UnsignedByteType
  t.minFilter = LinearFilter
  t.magFilter = LinearFilter
  t.unpackAlignment = 1
  t.needsUpdate = true
  return t
}
