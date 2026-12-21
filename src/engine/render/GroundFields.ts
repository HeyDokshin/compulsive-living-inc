/** The texture of the island's ground maps (see `ground/fields.ts`): one upload path whatever a map means. */
import { DataTexture, LinearFilter, RGBAFormat } from 'three'
import { CHANNELS, FIELD, packField, type CoverMap, type createFieldsUniforms, type FieldName } from './ground/fields'

export class GroundFields {
  private maps: (CoverMap | null)[] = [null, null, null, null]
  private dirty = [false, false, false, false]
  private packed = new Uint8Array(0)
  private texture: DataTexture | null = null
  private sizeX = 0
  private sizeZ = 0

  constructor(private uniforms: ReturnType<typeof createFieldsUniforms>) {}

  /** A map for a channel, or none. Every map is the island's size: one texel a column. */
  set(name: FieldName, map: CoverMap | null, originX: number, originZ: number): void {
    const channel = FIELD[name]
    if (map) {
      if (map.data.length !== map.sizeX * map.sizeZ) throw new Error(`Ground map "${name}": ${map.data.length} bytes for ${map.sizeX} × ${map.sizeZ}`)
      const other = this.maps.find((m, c) => m && c !== channel)
      if (other && (other.sizeX !== map.sizeX || other.sizeZ !== map.sizeZ))
        throw new Error(`Ground map "${name}" is ${map.sizeX} × ${map.sizeZ}, the others are ${other.sizeX} × ${other.sizeZ}: all are the island's size`)
    }
    this.maps[channel] = map
    this.dirty[channel] = true
    this.uniforms.uFieldsOn.value[channel] = map ? 1 : 0
    if (!map) {
      if (this.maps.every((m) => !m)) this.drop()
      return
    }
    if (map.sizeX !== this.sizeX || map.sizeZ !== this.sizeZ) {
      this.drop()
      this.sizeX = map.sizeX
      this.sizeZ = map.sizeZ
      this.packed = new Uint8Array(map.sizeX * map.sizeZ * CHANNELS)
      const tex = new DataTexture(this.packed, map.sizeX, map.sizeZ, RGBAFormat)
      tex.magFilter = tex.minFilter = LinearFilter
      this.texture = tex
      this.uniforms.uFields.value = tex
      this.dirty.fill(true)
    }
    this.uniforms.uFieldsOrigin.value = [originX, originZ]
    this.uniforms.uFieldsSize.value = [map.sizeX, map.sizeZ]
  }

  /** The map's bytes were written into. */
  changed(name: FieldName): void {
    this.dirty[FIELD[name]] = true
  }

  /** Before a frame is drawn: what changed since the last goes to the texture, once. */
  flush(): void {
    if (!this.texture) return
    let any = false
    for (let c = 0; c < CHANNELS; c++) {
      if (!this.dirty[c]) continue
      this.dirty[c] = false
      packField(this.packed, this.maps[c]?.data ?? null, c)
      any = true
    }
    if (any) this.texture.needsUpdate = true
  }

  dispose(): void {
    this.drop()
    this.maps.fill(null)
    this.uniforms.uFieldsOn.value.fill(0)
  }

  private drop(): void {
    this.texture?.dispose()
    this.texture = null
    this.uniforms.uFields.value = null
    this.sizeX = this.sizeZ = 0
  }
}
