/** The island's balance (panel F2; `config/terrain.json5` overrides), what the generation steps share, and their small maths. */
import { z, type WorldGenContext } from '@sdk'

/** The island's outline: round a deep bay, two halves with a neck, long with a hook, round a lagoon, with islets by it. */
export const SILHOUETTES = ['bay', 'lobes', 'hook', 'lagoon', 'islets'] as const
export type Silhouette = (typeof SILHOUETTES)[number]

/** What an island is remembered by: one of them big, a couple small. */
export const LANDMARKS = ['lake', 'falls', 'fork', 'ravine', 'stacks', 'spring', 'old_tree'] as const
export type LandmarkKind = (typeof LANDMARKS)[number]

/** What the land of an island is by its places (numbers in the map and in saves: added to, never reordered; 0: no zone). */
export const ZONES = ['none', 'green', 'meadow', 'wood', 'orchard', 'wetland', 'heights', 'dunes'] as const
export type ZoneKind = Exclude<(typeof ZONES)[number], 'none'>

const share = (v: number, label: string) => z.number().min(0).max(1).default(v).meta({ label, step: 0.01 })
/** So many per 1000 cells of land. */
const density = (v: number, label: string) =>
  z
    .number()
    .min(0)
    .max(2)
    .default(v)
    .meta({ label: `${label} per 1000 cells`, step: 0.01 })
/** Cells on a world 160 across; a smaller one has them in proportion. */
const cells = (v: number, label: string, max = 80) =>
  z
    .number()
    .min(0)
    .max(max)
    .default(v)
    .meta({ label: `${label} (cells)`, step: 0.5 })

export const Config = z.object({
  /** The composition: so many plans of an island are drawn from its seed, and the best is built. */
  plan: z
    .object({
      tries: z.number().int().min(1).max(20).default(6).meta({ label: 'plans per seed', step: 1 }),
      /** A plan with no more faults than this is taken at once. */
      enough: z.number().min(0).max(100).default(1).meta({ label: 'faults allowed', step: 0.5 }),
    })
    .prefault({}),
  island: z
    .object({
      /** Share of the world covered by the island (0.4 of 160×160 ≈ 10 000 cells), about the same for every seed. */
      size: z.number().min(0.1).max(0.6).default(0.4).meta({ label: 'island size (share)', step: 0.01 }),
      /** How far the shore wanders off the outline's own line, in long waves and in short ones, and how long those are. */
      coastWaves: cells(6, 'coast waves', 20),
      coastRipples: cells(2, 'coast ripples', 10),
      coastScale: z.number().min(0.005).max(0.2).default(0.024).meta({ label: 'coast scale', step: 0.002 }),
      /** Sea always left round the island, inside the world. */
      margin: cells(8, 'sea margin', 30),
      /** Land and inlets are nowhere narrower than this: a strip one cell wide is drawn mostly under water. */
      narrowest: z.number().int().min(1).max(8).default(4).meta({ label: 'narrowest land', step: 1 }),
      oceanDepth: z.number().int().min(1).max(10).default(3).meta({ label: 'ocean depth', step: 1 }),
      /** Shallow water this far from the shore, and all over a lagoon. */
      shallows: z.number().min(0).max(12).default(2.5).meta({ label: 'shallows (cells)', step: 0.5 }),
    })
    .prefault({}),
  /** The village green: flat, open to the sea, in the middle of the world. Nothing raised or wet comes nearer to it than `clear`. */
  green: z
    .object({
      width: cells(34, 'green width'),
      depth: cells(28, 'green depth'),
      clear: cells(5, 'clear round the green', 30),
      /** The way left open from it to the beach one lands on. */
      way: cells(14, 'way to the sea', 40),
    })
    .prefault({}),
  /** Land levels: the ground (level 1) and, where `count` is 2, raised land one `world.tier` higher. */
  tiers: z
    .object({
      count: z.number().int().min(1).max(2).default(2).meta({ step: 1 }),
      raised: share(0.27, 'raised land share'),
      /** How far the cliffs wander off a round hill's line. */
      waves: cells(4, 'cliff waves', 12),
      /** No spur or notch of a cliff is narrower than this. */
      calm: z.number().int().min(1).max(8).default(4).meta({ label: 'calmest cliff run', step: 1 }),
      /** Smaller hills are left out, smaller hollows filled (cells). */
      least: z.number().int().min(0).max(400).default(70).meta({ label: 'smallest hill (cells)', step: 5 }),
    })
    .prefault({}),
  rivers: z
    .object({
      density: density(0.31, 'rivers'),
      /** A river's width at its spring and at its mouth. */
      source: z.number().min(1).max(6).default(2).meta({ label: 'width at the source', step: 0.1 }),
      mouth: z.number().min(1).max(8).default(4.6).meta({ label: 'width at the mouth', step: 0.1 }),
      /** How wide the big waterfall is (cells of its lip); any other is as wide as the river's source. */
      falls: z.number().int().min(1).max(8).default(5).meta({ label: 'big waterfall (cells)', step: 1 }),
      meander: z.number().min(0).max(8).default(3).meta({ step: 0.1 }),
      /** Courses shorter or longer than this are turned down. */
      shortest: cells(24, 'shortest river'),
      longest: cells(85, 'longest river', 200),
    })
    .prefault({}),
  ponds: z
    .object({
      density: density(0.31, 'ponds'),
      radius: z.number().min(1).max(8).default(3).meta({ step: 0.1 }),
      /** The lake: so many cells of water on a world 160 across, an islet in it. */
      lake: z.number().int().min(20).max(600).default(205).meta({ label: 'lake (cells)', step: 5 }),
      islet: z.number().min(0).max(6).default(2.6).meta({ label: 'islet in the lake (radius)', step: 0.1 }),
    })
    .prefault({}),
  zones: z
    .object({
      /** The size zones come to, more or less, and the least a zone may have (cells). */
      size: z.number().int().min(100).max(2000).default(540).meta({ label: 'zone (cells)', step: 10 }),
      least: z.number().int().min(0).max(1000).default(250).meta({ label: 'smallest zone (cells)', step: 10 }),
    })
    .prefault({}),
  /** How many small landmarks an island has besides its big one. */
  landmarks: z.number().int().min(0).max(5).default(2).meta({ label: 'small landmarks', step: 1 }),
  coast: z
    .object({
      sand: share(0.5, 'sandy shore'),
      rock: share(0.2, 'rocky shore'),
      /** How deep a beach is, at its ends and in its middle. */
      narrow: z.number().min(1).max(12).default(2.5).meta({ label: 'beach at its ends', step: 0.5 }),
      wide: z.number().min(1).max(16).default(6).meta({ label: 'beach in its middle', step: 0.5 }),
      /** How green the hollows behind the dunes are (0: bare sand). */
      hollows: z.number().min(0).max(2).default(0.65).meta({ label: 'green hollows of the dunes', step: 0.05 }),
    })
    .prefault({}),
  /** Walkability: bridges over rivers and straits until the whole of the ground level is reachable (raised land is for ladders). */
  paths: z
    .object({
      /** Highest step a walker can climb or drop (must match the player's step height). */
      step: z.number().int().min(1).max(4).default(1).meta({ step: 1 }),
      maxBridge: z.number().int().min(2).max(16).default(9).meta({ label: 'max bridge length', step: 1 }),
      maxConnectors: z.number().int().min(0).max(100).default(40).meta({ label: 'max bridges', step: 1 }),
      /** Regions smaller than this (cells) are ignored when connecting. */
      minRegion: z.number().int().min(1).max(500).default(16).meta({ label: 'min region', step: 1 }),
      /** A bridge is put across a river where the way round by the others is longer than this (cells). */
      detour: z.number().int().min(10).max(500).default(70).meta({ label: 'longest way round', step: 5 }),
    })
    .prefault({}),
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

/** A place an island is remembered by: its middle cell and how far it reaches. */
export interface Landmark {
  kind: LandmarkKind
  x: number
  z: number
  r: number
}

/** The island on paper, before any of it is built: what is where. Every map is a number per column. */
export interface IslandPlan {
  silhouette: Silhouette
  /** 1: land. */
  land: Uint8Array
  /** −1 in the sea, 0 on the ground, 1 on raised land. */
  tier: Int8Array
  /** Fresh water: 0 none, else `WATER_RIVER` or `WATER_POND`. */
  water: Uint8Array
  /** Rocks standing in the sea: how high over it (0: none). */
  stacks: Uint8Array
  /** Numbers of `ZONES`; 0 in the sea. */
  zones: Uint8Array
  /** 1: the salt water of a lagoon. */
  lagoon: Uint8Array
  /** The middle of the village green. */
  green: { x: number; z: number }
  /** The shore one lands on: the first cell of the sea on the way from the green. */
  landing: { x: number; z: number }
  /** The big landmark first. */
  landmarks: Landmark[]
  waterfalls: number
  /** What is wrong with it, and how much (0: nothing). */
  faults: Record<string, number>
}

/** Data the terrain steps share through `ctx.data` (other plugins may read it too). */
export interface TerrainData {
  plan: IslandPlan
  land: Uint8Array
  tier: Int8Array
  /** Inland water carved per column: 0 = none, 1 = river, 2 = pond (see `WATER_RIVER`, `WATER_POND`). */
  river: Uint8Array
  oceanDistance: Int16Array
  /** Share of the world that is land after shaping. */
  landFraction: number
  /** Bridge deck height per column (0 = none). Filled by `connect`. */
  bridge?: Int16Array
  /** Walkable regions left after connecting (1 = all of the ground level is reachable). */
  regions?: number
  bridgesBuilt?: number
}

export const WATER_RIVER = 1
export const WATER_POND = 2

export const td = (ctx: WorldGenContext) => ctx.data.terrain as TerrainData

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)
export const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
/** The lesser of two distances, the corner between them rounded over `k`. */
export const smin = (a: number, b: number, k: number): number => {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}
/** How far (px, pz) is from the stretch between two points. */
export function fromStretch(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax
  const dz = bz - az
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1), 0, 1)
  return Math.hypot(px - ax - dx * t, pz - az - dz * t)
}
