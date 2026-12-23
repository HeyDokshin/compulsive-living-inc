import type { SceneUniforms } from '../SceneUniforms'
import { Vector3, type Color } from 'three'
import { GI_RANGE as RANGE } from './giShader'
import type { BlockTable } from '../../world/mesher/mesher'
import type { VoxelWorld } from '../../world/VoxelWorld'
import { GiBaker, type GiBox, type GiParams, type GiVolume } from './irradiance'
import { giSnapshot, volumeTexture } from './giWorld'
import type { GiRequest, GiResponse } from './gi.worker'
import { LampBounce, type LampBounceSettings } from './LampBounce'
// Inlined as a blob so the game also runs from a single HTML file opened via file://.
import GiWorker from './gi.worker?worker&inline'

export interface GiSettings extends GiParams {
  enabled: boolean
  sky: number
  /** Bent normals: how far the fill light's normal leans to the open sky (0 = off), over a step of so many blocks. */
  bent: number
  bentStep: number
  bounce: number
  bias: number
  sunStep: number
  fade: number
  boxColor: [number, number, number]
  /** The lamps' own bounce (`LampBounce`). */
  lamps: LampBounceSettings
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
  /** The lamps' bounce, on the island and in rooms. */
  readonly lamps: LampBounce

  constructor(
    private uniforms: SceneUniforms,
    private readonly world: VoxelWorld,
    private readonly table: () => BlockTable,
    /** Things that stop light (houses, rocks…), in world blocks. */
    private readonly boxes: () => GiBox[],
  ) {
    this.lamps = new LampBounce(uniforms, table, boxes)
  }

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
    this.lamps.boxesChanged()
  }

  /**
   * Every frame: the sun's bounce on the island only (rooms, icons and other pictures keep their light),
   * the lamps' in whatever `world` is drawn; `lampGain` is how bright the lamps are as a whole (0…1).
   */
  frame(dt: number, sunDir: Vector3, s: GiSettings, world: VoxelWorld, onIsland: boolean, lampGain: number): void {
    if (onIsland) this.update(dt, sunDir, s)
    this.uniforms.gi.uGIOn.value = onIsland && s.enabled && this.baked ? 1 : 0
    this.lamps.update(dt, world, lampGain, s.lamps)
  }

  /** After the frame: pictures drawn outside it (icons, previews) take none of this light. */
  rest(): void {
    this.uniforms.gi.uGIOn.value = 0
    this.uniforms.gi.uGILampsOn.value = 0
  }

  /** Every frame on the island: keep the bake fresh and fade the new one in. */
  update(dt: number, sunDir: Vector3, s: GiSettings): void {
    if (Number.isFinite(dt)) this.now += dt
    const u = this.uniforms.gi
    u.uGIBias.value = s.bias
    u.uGISky.value = s.sky
    u.uGIBent.value = s.bent
    u.uGIBentStep.value = s.bentStep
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
      this.send({ kind: 'world', world: giSnapshot(this.world, this.table(), this.boxes(), s.boxColor) })
      this.worldSent = true
      this.worldDirtyAt = -1
    }
    this.bakedSun.copy(this.sunNow)
    const params: GiParams = { cell: s.cell, rays: s.rays, reach: s.reach, above: s.above, range: RANGE }
    this.send({ kind: 'bake', id: this.nextId++, sun: [this.sunNow.x, this.sunNow.y, this.sunNow.z], params })
  }

  /** What one stored unit of bounce is worth this frame. */
  setSun(color: Color, intensity: number, bounce: number): void {
    this.uniforms.gi.uGISun.value.copy(color).multiplyScalar(intensity * bounce * RANGE)
  }

  private send(m: GiRequest): void {
    if (this.worker) {
      if (m.kind !== 'world') this.waiting = m.id
      this.worker.postMessage(m, m.kind === 'world' ? [m.world.vol.buffer] : [])
      return
    }
    if (m.kind === 'world') this.baker = new GiBaker(m.world)
    else if (m.kind === 'bake' && this.baker) this.show(this.baker.bake(m.sun, m.params))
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

  dispose(): void {
    this.worker?.terminate()
    this.worker = null
    this.lamps.dispose()
    if (this.baked) {
      this.uniforms.gi.uGIA.value.dispose()
      this.uniforms.gi.uGIB.value.dispose()
      this.baked = false
    }
  }
}
