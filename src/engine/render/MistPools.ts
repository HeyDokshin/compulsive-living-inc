import { DataTexture, LinearFilter, RedFormat, Vector4 } from 'three'

/** Where mist pools on the island (a plugin's map, `render.weather.mistPools`) as a texture for the haze pass. */
export class MistPools {
  map: DataTexture | null = null
  /** How much of it lies (0…1). */
  amount = 0
  /** The island's corner and size (blocks): x, z, sizeX, sizeZ. */
  readonly at = new Vector4(0, 0, 1, 1)

  constructor(private readonly origin: () => { originX: number; originZ: number }) {}

  /** A byte a column (x + z · sizeX), or none. Call again after writing into the map. */
  set(map: { sizeX: number; sizeZ: number; data: Uint8Array } | null): void {
    if (!map) {
      this.map?.dispose()
      this.map = null
      return
    }
    const img = this.map?.image as { width: number; height: number; data: Uint8Array } | undefined
    if (!this.map || img!.width !== map.sizeX || img!.height !== map.sizeZ || img!.data !== map.data) {
      this.map?.dispose()
      this.map = new DataTexture(map.data, map.sizeX, map.sizeZ, RedFormat)
      this.map.magFilter = this.map.minFilter = LinearFilter
    }
    this.map.needsUpdate = true
    const o = this.origin()
    this.at.set(o.originX, o.originZ, map.sizeX, map.sizeZ)
  }
}
