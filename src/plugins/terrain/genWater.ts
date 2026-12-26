/** Steps 200 and 210: the fresh water of the plan, dug into the land: rivers with their falls, then the lake and the ponds. */
import type { WorldGenContext } from '@sdk'
import { td, WATER_POND, WATER_RIVER } from './genConfig'
import { groundOfTier } from './genGrid'

/** A bed one block below the ground it lies on, water up to the brim (it is drawn a little lower, just under the grass). */
function dig(ctx: WorldGenContext, kind: number): void {
  const t = td(ctx)
  const { water } = t.plan
  for (let i = 0; i < water.length; i++) {
    if (water[i] !== kind || !t.land[i]) continue
    const brim = groundOfTier(ctx.ground, t.tier[i]!, ctx.tier)
    ctx.heightMap[i] = brim - 1
    ctx.waterMap[i] = brim
    t.river[i] = kind
  }
}

export const rivers = (ctx: WorldGenContext): void => dig(ctx, WATER_RIVER)
export const ponds = (ctx: WorldGenContext): void => dig(ctx, WATER_POND)
