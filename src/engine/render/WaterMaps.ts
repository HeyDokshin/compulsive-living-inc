/** The island water's maps for its shader: flow, shoreline and what stands in it, and where a bobber touches it. */
import type { SceneUniforms } from './SceneUniforms'
import { DataTexture, LinearFilter, MathUtils, RedFormat, RGBAFormat } from 'three'
import type { ChunkRenderer } from './ChunkRenderer'
import type { WaterCharacter } from './waterCharacter'
import type { WaterContact } from './waterField'

export class WaterMaps {
  private waterMapTexture: DataTexture | null = null
  private shoreMapTexture: DataTexture | null = null
  private contactMapTexture: DataTexture | null = null

  constructor(
    private uniforms: SceneUniforms,
    private island: ChunkRenderer,
  ) {}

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
    u.uHasContact.value = this.contactMapTexture ? 1 : 0
    if (!map) {
      u.uWaterMapOn.value = 0
      this.setContact(null)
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
  }
}
