/**
 * Mist pooling of a still night: the map of where it gathers (hollows, water, woods) is worked out from the island
 * when it is made and again each day (trees grow, are felled), at the next frame under the open sky: a house or an
 * islet is another world, and a loaded island has no trees yet when it is generated. How much of it lies follows the
 * hour of light (from after the sunset until after the sunrise), the wind and the rain. Drawn by the engine's haze
 * (`render.weather.mistPools`).
 */
import type { PluginApi } from '@sdk'
import type { WeatherConfig } from './config'
import { mistPools, poolsNow } from './pools'

export class NightMist {
  private map: { sizeX: number; sizeZ: number; data: Uint8Array } | null = null

  private dirty = true

  constructor(
    private readonly api: PluginApi,
    private readonly cfg: WeatherConfig,
  ) {}

  /** The island has changed: the map is worked out again. */
  stale(): void {
    this.dirty = true
  }

  /** Where it pools, from the island as it is now. */
  private build(): void {
    const w = this.api.world
    const { sizeX, sizeZ } = w
    if (!sizeX || !sizeZ) return
    this.dirty = false
    const n = sizeX * sizeZ
    const land = new Int16Array(n)
    const water = new Uint8Array(n)
    const trees = new Uint8Array(n)
    const liquid = new Set(
      this.api
        .registry('blocks')
        .resolve('#core:liquid')
        .map((b) => b.id),
    )
    for (let z = 0; z < sizeZ; z++)
      for (let x = 0; x < sizeX; x++) {
        const i = x + z * sizeX
        const y = w.surfaceY(x, z)
        land[i] = y
        if (liquid.has(w.getBlock(x, y, z))) water[i] = 1
      }
    for (const e of this.api.entities.query('tree', 'transform')) {
      const x = Math.floor(e.transform.x)
      const z = Math.floor(e.transform.z)
      if (x >= 0 && z >= 0 && x < sizeX && z < sizeZ) trees[x + z * sizeX] = 1
    }
    if (!this.map || this.map.sizeX !== sizeX || this.map.sizeZ !== sizeZ) this.map = { sizeX, sizeZ, data: new Uint8Array(n) }
    mistPools(this.map.data, sizeX, sizeZ, land, water, trees, this.cfg.pools)
    this.api.render.weather.mistPools(this.map)
  }

  /** How much of it lies now (0…1), outdoors (`out` 1) or not (0). */
  amount(wind: number, rain: number, out: number): number {
    // (an islet is out of doors too, but it is not the island: the map waits until one is home)
    if (out && this.dirty && this.api.interiors.current === null) this.build()
    if (!this.map) return 0
    return poolsNow(this.api.time.sunHour, wind, rain, this.cfg.pools) * this.cfg.pools.most * out
  }
}
