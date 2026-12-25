import { seededRandom, type PluginApi } from '@sdk'
import type { InventoryService } from './index'

/** Shells on sand cells near the water, deterministic per world seed. */
export function scatterShells(api: PluginApi, count: number, service: Pick<InventoryService, 'spawnDrop'>): void {
  const w = api.world
  const blocks = api.registry('blocks')
  const rand = seededRandom(w.seed ^ 0x5eed)
  const spots: Array<[number, number, number]> = []
  for (let z = 2; z < w.sizeZ - 2; z++) {
    for (let x = 2; x < w.sizeX - 2; x++) {
      const y = w.surfaceY(x, z)
      // dry sand only: sand on top and nothing (no water) above it
      if (y <= 0 || !blocks.isTagged(w.getBlock(x, y - 1, z), '#core:beach') || w.getBlock(x, y, z) !== w.AIR) continue
      let nearWater = false
      for (let dz = -2; dz <= 2 && !nearWater; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          // water surfaces sit a little below the beach: look a few cells down
          for (let dy = 1; dy <= 3 && !nearWater; dy++) {
            if (blocks.isTagged(w.getBlock(x + dx, y - dy, z + dz), '#core:liquid')) nearWater = true
          }
          if (nearWater) break
        }
      }
      if (nearWater) spots.push([x, y, z])
    }
  }
  for (let left = count; left > 0 && spots.length;) {
    const [x, y, z] = spots.splice(Math.floor(rand() * spots.length), 1)[0]!
    // shells are washed up by the water: the one thing that belongs at its edge
    if (api.placement.fits(x, z, { shore: true }) === null) continue
    left--
    service.spawnDrop('core:shell', 1, x + 0.5, y, z + 0.5)
  }
}
