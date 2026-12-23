/** The island water's maps for its shader: flow, shoreline and what stands in it, and where a bobber touches it. */
import type { SceneUniforms } from './SceneUniforms'
import { DataTexture, LinearFilter, MathUtils, RedFormat, RGBAFormat, type WebGLRenderer } from 'three'
import type { EngineConfig } from '../engineConfig'
import { LocalWaterWaves, type WaterWaves } from './LocalWaterWaves'
import { WaterWavesGpu, waveDevice } from './webgpu/WaterWavesGpu'
import type { ChunkRenderer } from './ChunkRenderer'
import type { WaterCharacter } from './waterCharacter'
import type { WaterContact } from './waterField'

export class WaterMaps {
  private waterMapTexture: DataTexture | null = null
  private shoreMapTexture: DataTexture | null = null
  private contactMapTexture: DataTexture | null = null

  private waves?: WaterWaves
  /** The WebGPU device of the experimental wave step, once the browser has given one. */
  private device: GPUDevice | null = null
  private asked = false
  private look?: EngineConfig['render']['water']
  private hdr = false

  constructor(
    private uniforms: SceneUniforms,
    private island: ChunkRenderer,
  ) {}

  configure(look: EngineConfig['render']['water'], hdr: boolean): void {
    const active = hdr && this.island.round !== null
    const waves = active && look.localWaves
    this.look = look
    this.hdr = hdr
    if (waves && look.waveCompute === 'webgpu' && !this.asked) void this.askDevice()
    // the WebGL step is the game's own; the WebGPU one stands in only while a device is in hand
    const gpu = waves && look.waveCompute === 'webgpu' ? this.device : null
    if (this.waves && (!waves || this.waves instanceof WaterWavesGpu !== !!gpu)) {
      this.waves.dispose()
      this.waves = undefined
    }
    if (waves) this.waves ??= gpu ? new WaterWavesGpu(this.uniforms, gpu) : new LocalWaterWaves(this.uniforms)
    const material = this.island.roundWaterMaterial
    const defines = (material.defines ??= {})
    const refract = active && look.sceneRefraction
    if (!!defines.WATER_REFRACTION !== refract) {
      if (refract) defines.WATER_REFRACTION = 1
      else delete defines.WATER_REFRACTION
      material.needsUpdate = true
    }
    if (!!defines.LOCAL_WATER_WAVES !== waves) {
      if (waves) defines.LOCAL_WATER_WAVES = 1
      else delete defines.LOCAL_WATER_WAVES
      material.needsUpdate = true
    }
  }

  /** Ask the browser for a device once; when it answers, or the device is lost later, choose the wave step again. */
  private async askDevice(): Promise<void> {
    this.asked = true
    const device = await waveDevice()
    // the picture may have been taken down while the browser was thinking
    if (!this.look) return device?.destroy()
    this.device = device
    void device?.lost.then(() => {
      if (this.device !== device) return
      this.device = null
      if (this.look) this.configure(this.look, this.hdr)
    })
    if (device && this.look) this.configure(this.look, this.hdr)
  }

  reset(): void {
    this.waves?.reset()
  }

  update(renderer: WebGLRenderer, dt: number, x: number, z: number): void {
    this.waves?.update(renderer, dt, x, z)
  }

  impulse(x: number, z: number, radius: number, strength: number, heading?: number): void {
    this.waves?.add(x, z, radius, strength, heading)
  }

  /** Is there a map of the water's character to draw by? */
  get on(): boolean {
    return this.waterMapTexture !== null
  }

  /** Upload the flow, shoreline and obstacle fields together. Reuse storage across terrain edits. */
  setCharacter(map: WaterCharacter | null): void {
    const upload = (previous: DataTexture | null, data: Uint8Array | undefined, width: number, height: number, red = false, linear = true) => {
      if (!data || width <= 0 || height <= 0) {
        previous?.dispose()
        return null
      }
      if (previous?.image.width === width && previous.image.height === height) {
        previous.image.data = data
        previous.needsUpdate = true
        return previous
      }
      previous?.dispose()
      const tex = new DataTexture(data, width, height, red ? RedFormat : RGBAFormat)
      if (linear) tex.magFilter = tex.minFilter = LinearFilter
      tex.unpackAlignment = 1
      tex.needsUpdate = true
      return tex
    }
    const res = map?.resolution ?? 1,
      sx = map?.sizeX ?? 0,
      sz = map?.sizeZ ?? 0
    const u = this.uniforms.water
    u.uWaterMap.value = this.waterMapTexture = upload(this.waterMapTexture, map?.data, sx * res, sz * res)
    u.uShoreMap.value = this.shoreMapTexture = upload(this.shoreMapTexture, map?.shore, sx, sz, false, false)
    u.uContactMap.value = this.contactMapTexture = upload(this.contactMapTexture, map?.contact, sx * res, sz * res, true)
    u.uHasShore.value = this.shoreMapTexture ? 1 : 0
    this.uniforms.waveMap.hasWaveMask.value = map?.waveMask ? 1 : 0
    this.uniforms.waveMap.seaLevel.value = map?.seaLevel ?? 0
    u.uHasContact.value = this.contactMapTexture ? 1 : 0
    if (!map) {
      u.uWaterMapOn.value = 0
      this.setContact(null)
      this.reset()
      return
    }
    u.uWaterMapOrigin.value = [this.island.world.originX, this.island.world.originZ]
    u.uWaterMapSize.value = [sx, sz]
    u.uContactTexel.value = [1 / (sx * res), 1 / (sz * res)]
  }

  setContact(contact: WaterContact | null): void {
    const u = this.uniforms.water
    if (!contact || !Number.isFinite(contact.x + contact.y + contact.z + contact.radius + contact.strength)) {
      u.uBobberContactStrength.value = 0
      return
    }
    const at = u.uBobberContact.value
    at[0] = contact.x
    at[1] = contact.y
    at[2] = contact.z
    at[3] = Math.max(0, contact.radius)
    u.uBobberContactStrength.value = MathUtils.clamp(contact.strength, 0, 1)
  }

  dispose(): void {
    this.setCharacter(null)
    this.waves?.dispose()
    this.waves = undefined
    this.look = undefined
    const { device } = this
    this.device = null
    if (device) {
      device.destroy()
      this.asked = false
    }
  }
}
