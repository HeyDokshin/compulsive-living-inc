/**
 * Pure island generation steps (no plugin wiring), so they can be unit-tested.
 * Step order: plan (50) → shape (100) → rivers (200) → ponds (210) → paths (250) → surface (300) → voxels (400).
 */
import type { WorldGenContext } from '@sdk'
import { type Config, type TerrainData, WATER_POND } from './genConfig'
import { connect } from './genPaths'
import { plan } from './genPlan'
import { shape } from './genShape'
import { surface, voxels } from './genSurface'
import { ponds, rivers } from './genWater'

export { Config, LANDMARKS, SILHOUETTES, td, WATER_POND, WATER_RIVER, ZONES } from './genConfig'
export type { IslandPlan, Landmark, LandmarkKind, Silhouette, TerrainData, ZoneKind } from './genConfig'
export { fillEnclosedWater, groundOfTier, seaBedY, seaRing, tileRects } from './genGrid'

/** The steps of an island, in order: what the plugin registers, and what tests make islands with. */
export const STEPS: ReadonlyArray<{ id: string; order: number; description: string; run: (ctx: WorldGenContext, cfg: Config) => void }> = [
  {
    id: 'terrain:plan',
    order: 50,
    description: 'The island on paper: outline, hills, water, landmarks and zones',
    run: (ctx, cfg) => void (ctx.data.plan = plan(ctx, cfg)),
  },
  { id: 'terrain:shape', order: 100, description: 'Land on two levels and the bottom of the sea', run: shape },
  { id: 'terrain:rivers', order: 200, description: 'Rivers from the hills to the sea, with waterfalls', run: rivers },
  { id: 'terrain:ponds', order: 210, description: 'The lake and the ponds', run: ponds },
  { id: 'terrain:paths', order: 250, description: 'Bridges over rivers and straits until the ground level is walkable', run: connect },
  { id: 'terrain:surface', order: 300, description: 'Beaches, rocky shores and the soil of each zone', run: surface },
  { id: 'terrain:voxels', order: 400, description: 'Write columns (surface, soil, rock) and water into the world', run: voxels },
]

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
