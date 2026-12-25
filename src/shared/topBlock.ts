import type { PluginApi } from '../engine/plugins/PluginApi'

/**
 * Height of the top block itself in a column, water too (the ground's level when the column is empty). Not
 * `world.surfaceY`: that is the free cell over the top solid block, under the sea its bed.
 */
export function topBlockY(world: Pick<PluginApi['world'], 'height' | 'AIR' | 'ground' | 'getBlock'>, x: number, z: number): number {
  for (let y = world.height - 1; y >= 0; y--) if (world.getBlock(x, y, z) !== world.AIR) return y
  return world.ground
}
