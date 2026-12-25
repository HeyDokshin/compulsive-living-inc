/** The island's balance (panel F2; `config/terrain.json5` overrides), what the generation steps share, and their small maths. */
import { z, type WorldGenContext } from '@sdk'

export const ISLAND_ARCHETYPES = ['classic', 'crescent', 'peninsula', 'twin', 'long'] as const
export type IslandArchetype = (typeof ISLAND_ARCHETYPES)[number]

export const ELEVATION_LAYOUTS = ['highland', 'twin_hills', 'ridge', 'coastal_bluffs', 'clusters'] as const
export type ElevationLayout = (typeof ELEVATION_LAYOUTS)[number]

export const Config = z.object({
  island: z
    .object({
      /** Share of the world covered by the island (0.4 of 128×128 ≈ 6 500 cells), same for every seed. */
      size: z.number().min(0.1).max(0.6).default(0.4).meta({ label: 'island size (share)', step: 0.01 }),
      coastNoise: z.number().min(0).max(1).default(0.2).meta({ label: 'coast noise', step: 0.01 }),
      coastScale: z.number().min(0.005).max(0.2).default(0.045).meta({ label: 'coast scale', step: 0.005 }),
      oceanDepth: z.number().int().min(1).max(10).default(3).meta({ label: 'ocean depth', step: 1 }),
      /** 0 = classic round island, 1 = full per-seed silhouette archetype variation. */
      variety: z.number().min(0).max(1).default(1).meta({ label: 'shape variety', step: 0.05 }),
    })
    .prefault({}),
  /** Land levels: the ground (level 1) and, where `count` is 2, raised land one `world.tier` higher. */
  tiers: z
    .object({
      count: z.number().int().min(1).max(2).default(2).meta({ step: 1 }),
      scale: z.number().min(0.005).max(0.2).default(0.03).meta({ step: 0.005 }),
      inlandBias: z.number().min(0).max(2).default(0.9).meta({ label: 'inland bias', step: 0.05 }),
      /** Raises or lowers all land: below 0 more of the island stays on the ground level. */
      offset: z.number().min(-1).max(1).default(-0.45).meta({ step: 0.05 }),
      /** At least this share of the land is on the ground level, where raised land can't be walked onto (`world.tier` over a step). */
      lowShare: z.number().min(0).max(1).default(0.62).meta({ label: 'low land share', step: 0.02 }),
      smoothing: z.number().int().min(0).max(6).default(2).meta({ step: 1 }),
      /** 0 = classic central bias, 1 = full per-seed elevation layout variation. */
      variety: z.number().min(0).max(1).default(1).meta({ label: 'hill layout variety', step: 0.05 }),
    })
    .prefault({}),
  rivers: z
    .object({
      count: z.number().int().min(0).max(6).default(2).meta({ step: 1 }),
      width: z.number().int().min(1).max(6).default(2).meta({ step: 1 }),
      /** Raised land this close to a river's bank is level with it (blocks). */
      valley: z.number().min(0).max(8).default(3).meta({ step: 0.5 }),
      meander: z.number().min(0).max(2).default(0.9).meta({ step: 0.05 }),
      /** Start rivers on raised land when possible so they plunge over cliffs as waterfalls. */
      highland: z.boolean().default(true).meta({ label: 'highland waterfalls' }),
      /** Extra river half-width at the mouth (estuary widening). */
      estuary: z.number().min(0).max(3).default(1.2).meta({ label: 'estuary widening', step: 0.1 }),
    })
    .prefault({}),
  ponds: z
    .object({
      count: z.number().int().min(0).max(10).default(2).meta({ step: 1 }),
      radius: z.number().min(1).max(8).default(2.6).meta({ step: 0.1 }),
    })
    .prefault({}),
  coast: z
    .object({
      /** Mix of sandy coves and grassy meadow shores along the coast. */
      variety: z.number().min(0).max(1).default(0.8).meta({ label: 'coast variety', step: 0.05 }),
      /** Stone/cliff rim on exposed capes and coastal bluffs. */
      rockyHeadlands: z.number().min(0).max(1).default(0.35).meta({ label: 'rocky headlands', step: 0.05 }),
      /** Sparse inland dirt/stone accent patches (kept small so lawns stay open for buildings). */
      inlandPatches: z.number().min(0).max(1).default(0.35).meta({ label: 'inland earth/stone', step: 0.05 }),
    })
    .prefault({}),
  beachWidth: z.number().int().min(0).max(12).default(4).meta({ label: 'beach width', step: 1 }),
  /** Walkability: stairs between terraces and bridges over rivers until the whole island is reachable. */
  paths: z
    .object({
      /** Highest step a walker can climb or drop (must match the player's step height). */
      step: z.number().int().min(1).max(4).default(1).meta({ step: 1 }),
      maxBridge: z.number().int().min(2).max(16).default(8).meta({ label: 'max bridge length', step: 1 }),
      maxConnectors: z.number().int().min(0).max(100).default(40).meta({ label: 'max stairs+bridges', step: 1 }),
      /** Regions smaller than this (cells) are ignored when connecting. */
      minRegion: z.number().int().min(1).max(500).default(16).meta({ label: 'min region', step: 1 }),
    })
    .prefault({}),
  /**
   * An island from a save without its kinds of water: today's generator is asked for them if at least this share of the
   * rivers and ponds it makes of the seed are on the island (its own: all of them; an older generator's: half at most).
   */
  sameIsland: z.number().min(0).max(1).default(0.75).meta({ label: 'same island (share)', step: 0.05 }),
  /** Decoration only: flat sea and sea bed drawn past the world edge so the island doesn't float in the sky. */
  seaBackdrop: z.boolean().default(true).meta({ label: 'sea backdrop' }),
  /** Grid cells per tile of the sea backdrop. */
  seaTile: z.number().int().min(4).max(128).default(32).meta({ label: 'sea tile', step: 1 }),
  /** Time a frame may spend on working out the water's currents anew after the land has changed (ms). */
  waterBudget: z.number().min(0.5).max(10).default(1.5).meta({ label: 'water field budget (ms)', step: 0.5 }),
  blocks: z
    .object({
      grass: z.string().default('core:grass'),
      dirt: z.string().default('core:dirt'),
      sand: z.string().default('core:sand'),
      cliff: z.string().default('core:cliff'),
      stone: z.string().default('core:stone'),
      water: z.string().default('core:water'),
      planks: z.string().default('core:planks'),
    })
    .prefault({}),
})
export type Config = z.infer<typeof Config>

/** Data the terrain steps share through `ctx.data` (other plugins may read it too). */
export interface TerrainData {
  land: Uint8Array
  tier: Int8Array
  /** Inland water carved per column: 0 = none, 1 = river, 2 = pond (see `WATER_RIVER`, `WATER_POND`). */
  river: Uint8Array
  oceanDistance: Int16Array
  /** Share of the world that is land after shaping. */
  landFraction: number
  /** Island silhouette archetype chosen from the seed. */
  archetype?: IslandArchetype
  /** Elevation / terrace layout chosen from the seed. */
  elevation?: ElevationLayout
  /** Number of highland-to-lowland waterfalls carved by `rivers`. */
  waterfalls?: number
  /** Bridge deck height per column (0 = none). Filled by `connect`. */
  bridge?: Int16Array
  /** 1 where `connect` built stairs. */
  stairs?: Uint8Array
  /** Walkable regions left after connecting (1 = whole island reachable). */
  regions?: number
  stairsBuilt?: number
  bridgesBuilt?: number
}

export const td = (ctx: WorldGenContext) => ctx.data.terrain as TerrainData

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)
export const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
export const smin = (a: number, b: number, k: number): number => {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}
