/**
 * Pure island generation steps (no plugin wiring), so they can be unit-tested.
 * Step order: shape (100) → rivers (200) → ponds (210) → paths (250) → surface (300) → voxels (400).
 */
import type { TerrainData } from './genConfig'
import { WATER_POND } from './genWater'

export { Config, ELEVATION_LAYOUTS, ISLAND_ARCHETYPES, td, type ElevationLayout, type IslandArchetype, type TerrainData } from './genConfig'
export { MAX_LAND_RADIUS, fillEnclosedWater, groundOfTier, keepLargestComponent, quantile, seaBedY, seaRing, tileRects } from './genGrid'
export { connect, standHeight, walkRegions } from './genPaths'
export { shape } from './genShape'
export { surface, voxels } from './genSurface'
export { WATER_POND, WATER_RIVER, carve, ponds, rivers } from './genWater'

export type WaterKind = 'sea' | 'river' | 'pond'

/** What kind of water a column holds by generation: inland river or pond, or sea outside the land. */
export function waterKindAt(t: Pick<TerrainData, 'land' | 'river'>, i: number): WaterKind {
  const r = t.river[i]
  if (r === WATER_POND) return 'pond'
  if (r) return 'river'
  return t.land[i] ? 'pond' : 'sea' // water on land that wasn't carved (rare): treat as still water
}

/** Number of intervals on a tile edge abutting a finer offshore ring. */
export function seaEdges(sx: number, sz: number, offset: number, step: number) {
  return (ax: number, az: number, bx: number, bz: number) => {
    const x = (ax + bx) * 0.5 - offset,
      z = (az + bz) * 0.5 - offset
    const radius = Math.max(-x, -z, x - sx, z - sz)
    const r = Math.round(radius)
    if (Math.abs(radius - r) > 1e-6) return 1
    const fine = r === 1 ? step : r === 24 ? 1 : r === 64 ? 2 : r === 160 ? 4 : 0
    return fine ? Math.max(1, Math.round((bx - ax + bz - az) / fine)) : 1
  }
}
