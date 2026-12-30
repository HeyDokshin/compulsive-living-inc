/** Shells on the beaches: those a new island begins with, and those the tide brings every day since. */
import { seededRandom, type PluginApi } from '@sdk'
import type { InventoryService } from './index'

const SHELL = 'core:shell'

/** Dry sand by the water: where a shell may lie. */
function shoreCells(api: PluginApi): Array<[number, number, number]> {
  const w = api.world
  const blocks = api.registry('blocks')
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
  return spots
}

function strew(api: PluginApi, count: number, service: Pick<InventoryService, 'spawnDrop'>, rand: () => number): number {
  const lying = new Set<string>()
  for (const e of api.entities.query('item', 'transform')) lying.add(`${Math.floor(e.transform.x)},${Math.floor(e.transform.z)}`)
  const spots = count > 0 ? shoreCells(api) : []
  let left = count
  while (left > 0 && spots.length) {
    const [x, y, z] = spots.splice(Math.floor(rand() * spots.length), 1)[0]!
    // shells are washed up by the water: the one thing that belongs at its edge
    if (lying.has(`${x},${z}`) || api.placement.fits(x, z, { shore: true }) === null) continue
    left--
    service.spawnDrop(SHELL, 1, x + 0.5, y, z + 0.5)
  }
  return count - left
}

/** The shells of a new island, the same for every island of its seed. */
export function scatterShells(api: PluginApi, count: number, service: Pick<InventoryService, 'spawnDrop'>): void {
  strew(api, count, service, seededRandom(api.world.seed ^ 0x5eed))
}

/**
 * What the sea brings on a new day: up to `most` more, until so many lie on the beaches as on a new island (`full`).
 * Without it they would be gone for good once gathered, and tasks that ask for them could not be done.
 */
export function tide(api: PluginApi, most: number, full: number, service: Pick<InventoryService, 'spawnDrop'>): number {
  let there = 0
  // (thrown down by hand they are somebody's, not the sea's)
  for (const e of api.entities.query('item')) if (e.item.id === SHELL && !e.item.dropped) there++
  return strew(api, Math.min(most, full - there), service, () => api.random())
}
