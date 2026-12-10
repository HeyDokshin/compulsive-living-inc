/** Terraforming rules (pure, tested in tests/house.test.ts). */

export interface TerraformLimits {
  /** How far above / below its original height a column may go. */
  maxUp: number
  maxDown: number
  /** Never stand higher than this (the world's top level). */
  maxHeight: number
  /** Never this low or lower (keeps the ground level). */
  minHeight: number
}

/** How many blocks of a column the big shovel takes or puts at once: a whole `tier`, or what's missing to the actor's level. */
export function terraformStep(stand: number, actorY: number, tier: number): number {
  const off = Math.abs(stand - Math.round(actorY))
  return off ? Math.min(tier, off) : tier
}

/**
 * What the big shovel does to a column: a column standing higher than you is dug down ("lower"); one
 * level with you or lower gets a step on top ("raise"). `stand` = where one would stand on the column
 * (top solid + 1), `original` = that height on the freshly generated island, `tier` = blocks a step.
 */
export function terraformOp(stand: number, actorY: number, original: number, lim: TerraformLimits, tier = 1): 'raise' | 'lower' | null {
  const step = terraformStep(stand, actorY, tier)
  if (stand > Math.round(actorY)) {
    const after = stand - step
    return after >= original - Math.max(lim.maxDown, tier) && after > lim.minHeight ? 'lower' : null
  }
  const after = stand + step
  return after <= original + lim.maxUp && after <= lim.maxHeight ? 'raise' : null
}
