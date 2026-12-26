/** Step 100: the land of the plan and its two levels, and the bottom of the sea round it. */
import type { WorldGenContext } from '@sdk'
import { type Config, clamp, type IslandPlan, type TerrainData } from './genConfig'
import { computeOceanDistance, distanceTo, groundOfTier } from './genGrid'

/** Water never lies shallower than this over the sea's bottom: a block of it is a river's. */
const SHALLOW = 2
/** How fast the bottom falls away past the shallows (blocks a cell). */
const SLOPE = 0.4

export function shape(ctx: WorldGenContext, cfg: Config): void {
  const { sizeX, sizeZ } = ctx
  const n = sizeX * sizeZ
  const plan = ctx.data.plan as IslandPlan
  const { land, tier, stacks, lagoon } = plan
  const floor = ctx.noise('ocean-floor')
  const { oceanDepth, shallows } = cfg.island
  const away = distanceTo(land, sizeX, sizeZ)
  let area = 0
  for (let i = 0; i < n; i++) {
    if (land[i]) {
      area++
      ctx.heightMap[i] = stacks[i] ? ctx.ground + stacks[i]! : groundOfTier(ctx.ground, tier[i]!, ctx.tier)
      continue
    }
    const x = i % sizeX
    const z = Math.floor(i / sizeX)
    // from the shallows down to an uneven bottom, flat towards the world's edge to meet the bed round the world
    const wild = clamp(Math.min(x, z, sizeX - 1 - x, sizeZ - 1 - z) / 8, 0, 1)
    const deep = oceanDepth + 1 + floor(x * 0.08, z * 0.08) * 1.2 * wild
    const near = SHALLOW + Math.max(0, away[i]! - shallows) * SLOPE
    const depth = lagoon[i] ? SHALLOW : Math.max(SHALLOW, Math.round(deep + (Math.min(deep, near) - deep) * wild))
    ctx.heightMap[i] = Math.max(1, ctx.sea - depth)
    ctx.waterMap[i] = ctx.sea
  }
  const terrain: TerrainData = { plan, land, tier, river: new Uint8Array(n), oceanDistance: new Int16Array(n), landFraction: area / n }
  computeOceanDistance(terrain, sizeX, sizeZ)
  ctx.data.terrain = terrain
}
