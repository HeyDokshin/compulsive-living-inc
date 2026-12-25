/**
 * What a shovel may do with a cell (pure, tested in tests/plugins/landscaping/terraform.test.ts): the one place its rules are.
 *
 * Three modes: a hole (the small shovel), a step of land on top, a step of land off (the big one, as the player sets it). The answer
 * is a job, or why there is none. One can't lock oneself in: land that was put on can always be
 * taken off again from beside it.
 */

export const SHOVEL_MODES = ['hole', 'raise', 'lower'] as const
export type ShovelMode = (typeof SHOVEL_MODES)[number]
/** The big shovel's modes: it shapes the land; holes are the small shovel's. */
export const TERRAFORM_MODES = ['raise', 'lower'] as const satisfies readonly ShovelMode[]
export type TerraformMode = (typeof TERRAFORM_MODES)[number]

export interface TerraformLimits {
  /** How far above / below its original height a column may go. */
  maxUp: number
  maxDown: number
  /** Never stand higher than this (the world's top level). */
  maxHeight: number
  /** Never this low or lower (keeps the ground level). */
  minHeight: number
  /** Blocks in a step of land. */
  tier: number
}

/** The cell, as the shovel finds it. */
export interface Spot {
  /** Where one would stand on it (top solid + 1), and that height on the freshly generated island. */
  stand: number
  original: number
  /** The level the one with the shovel stands at. */
  feet: number
  /** What's on top: earth that can be dug, a path laid over it, water, the island's rock, the floor of something built, or something else too hard. */
  ground: 'soil' | 'path' | 'water' | 'rock' | 'built' | 'hard'
  /** Something (or someone else) is there; the digger is. */
  thing: boolean
  self: boolean
  /** A hole has been dug there. */
  hole: boolean
  /** There is ground all around it, as high as its own. */
  level: boolean
  /** The level of the highest hole right beside it, and of the highest water round it, corners too (top solid + 1; 0: none). */
  holeBy: number
  waterBy: number
}

export type Job = { op: 'fill' | 'hole' | 'raise' | 'lower'; step: number }
/** Why nothing can be done there. */
export type Refusal = 'path' | 'water' | 'rock' | 'built' | 'hard' | 'thing' | 'self' | 'uneven' | 'edge' | 'reach' | 'high' | 'low' | 'hole'

export const isJob = (p: Job | Refusal): p is Job => typeof p !== 'string'

/** How many blocks of a column are taken or put at once: a whole step of land, or what's missing to the level one stands on. */
function stepTo(stand: number, feet: number, tier: number): number {
  const off = Math.abs(stand - feet)
  return off ? Math.min(tier, off) : tier
}

export function shovelJob(mode: ShovelMode, s: Spot, lim: TerraformLimits): Job | Refusal {
  if (s.hole) return s.thing ? 'thing' : { op: 'fill', step: 1 }
  if (s.ground !== 'soil') return s.ground
  if (s.self) return 'self'
  if (s.thing) return 'thing'
  const feet = Math.round(s.feet)
  if (mode === 'hole') {
    // a hole is a hole, not landscaping: on the level one stands on, never a bite out of a ledge
    // or a channel for the water to come in
    if (feet !== s.stand) return 'uneven'
    if (s.waterBy >= s.stand) return 'water'
    return s.level ? { op: 'hole', step: 1 } : 'edge'
  }
  if (mode === 'raise') {
    if (s.stand > feet) return 'reach'
    const step = Math.min(stepTo(s.stand, feet, lim.tier), s.original + lim.maxUp - s.stand, lim.maxHeight - s.stand)
    return step > 0 ? { op: 'raise', step } : 'high'
  }
  // off a higher column down to one's own level; off one's own level, a step down
  const floor = Math.max(s.original - Math.max(lim.maxDown, lim.tier), lim.minHeight + 1)
  const step = Math.min(s.stand > feet ? stepTo(s.stand, feet, lim.tier) : lim.tier, s.stand - floor)
  if (step <= 0) return 'low'
  const after = s.stand - step
  if (s.holeBy > after) return 'hole'
  if (s.waterBy > after) return 'water'
  return { op: 'lower', step }
}
