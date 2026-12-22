import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, type Texture } from 'three'
import type { MaterialService } from '../materials/MaterialService'

/** Shared by every character material: how much fabric detail shows (grows in with the zoom). */
export const createFabricUniforms = () => ({
  uMatFade: { value: 0 },
})

/**
 * Procedural materials as fabric detail on characters (knit, denim, linen…). Each material becomes a
 * grey "detail" texture around 0.5 (its brightness, normalized), which multiplies the painted
 * color — so recolored clothes keep their color and get the weave. Mipmaps filter the detail
 * across zoom levels. All users of a material share one uniform, so regeneration updates them all.
 */
export class FabricTextures {
  private uniforms = new Map<string, { value: Texture }>()
  /** Pattern masks: a material's own brightness (motif = light), not normalized. */
  private masks = new Map<string, { value: Texture }>()
  private level = 0
  private token = 0
  private maskToken = 0
  private readonly neutral: DataTexture

  constructor(private materials: MaterialService) {
    this.neutral = new DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, RGBAFormat)
    this.neutral.needsUpdate = true
  }

  /** The uniform holding material `id`'s detail texture (neutral until it is rendered). */
  uniform(id: string): { value: Texture } {
    let u = this.uniforms.get(id)
    if (!u) {
      u = { value: this.neutral }
      this.uniforms.set(id, u)
      if (this.level) void this.render(id, u, this.level, this.token)
    }
    return u
  }

  /** A material as a motif mask for rare patterns (rendered once, at a fixed size). */
  mask(id: string): { value: Texture } {
    let u = this.masks.get(id)
    if (!u) {
      u = { value: this.neutral }
      this.masks.set(id, u)
      void this.renderMask(id, u, this.maskToken)
    }
    return u
  }

  private async renderMask(id: string, u: { value: Texture }, token: number): Promise<void> {
    if (!this.materials.has(id)) return
    const size = 256
    const px = await this.materials.render(id, size)
    if (!px || token !== this.maskToken) return
    const data = new Uint8Array(size * size * 4)
    for (let i = 0; i < size * size; i++) {
      const lum = px[i * 4]! * 0.299 + px[i * 4 + 1]! * 0.587 + px[i * 4 + 2]! * 0.114
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = lum
      data[i * 4 + 3] = 255
    }
    const tex = new DataTexture(data, size, size, RGBAFormat)
    tex.wrapS = tex.wrapT = RepeatWrapping
    tex.magFilter = LinearFilter
    tex.minFilter = LinearMipmapLinearFilter
    tex.generateMipmaps = true
    tex.needsUpdate = true
    const old = u.value
    u.value = tex
    if (old !== this.neutral) old.dispose()
  }

  /** Materials changed: render them again. */
  invalidate(): void {
    const level = this.level
    this.level = 0
    if (level) this.setLevel(level)
    const maskToken = ++this.maskToken
    for (const [id, u] of this.masks) void this.renderMask(id, u, maskToken)
  }

  /** Texels per tile wanted now (a power of two); re-renders when it changes. */
  setLevel(level: number): void {
    if (level === this.level) return
    this.level = level
    const token = ++this.token
    for (const [id, u] of this.uniforms) void this.render(id, u, level, token)
  }

  private async render(id: string, u: { value: Texture }, level: number, token: number): Promise<void> {
    // not loaded yet: stays plain until the materials arrive (they invalidate)
    if (!this.materials.has(id)) return
    const px = await this.materials.render(id, level)
    if (!px || token !== this.token) return
    const n = level * level
    let mean = 0
    for (let i = 0; i < n; i++) mean += px[i * 4]! * 0.299 + px[i * 4 + 1]! * 0.587 + px[i * 4 + 2]! * 0.114
    mean = Math.max(1, mean / n)
    const data = new Uint8Array(n * 4)
    for (let i = 0; i < n; i++) {
      const lum = px[i * 4]! * 0.299 + px[i * 4 + 1]! * 0.587 + px[i * 4 + 2]! * 0.114
      const v = Math.min(255, Math.round((128 * lum) / mean))
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v
      data[i * 4 + 3] = 255
    }
    const tex = new DataTexture(data, level, level, RGBAFormat)
    tex.wrapS = tex.wrapT = RepeatWrapping
    tex.magFilter = LinearFilter
    tex.minFilter = LinearMipmapLinearFilter
    tex.generateMipmaps = true
    tex.needsUpdate = true
    const old = u.value
    u.value = tex
    if (old !== this.neutral) old.dispose()
  }

  dispose(): void {
    this.token++
    this.maskToken++
    this.level = 0
    for (const u of this.uniforms.values()) {
      if (u.value !== this.neutral) u.value.dispose()
      u.value = this.neutral
    }
    for (const u of this.masks.values()) {
      if (u.value !== this.neutral) u.value.dispose()
      u.value = this.neutral
    }
    this.uniforms.clear()
    this.masks.clear()
    this.neutral.dispose()
  }
}
