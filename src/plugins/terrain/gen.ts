/**
 * Pure island generation steps (no plugin wiring), so they can be unit-tested.
 * Step order: shape (100) → rivers (200) → ponds (210) → paths (250) → surface (300) → voxels (400).
 */
import { z, type SurfaceRect, type WorldGenContext } from '@sdk'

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
  /** Decoration only: flat sea and sea bed drawn past the world edge so the island doesn't float in the sky. */
  seaBackdrop: z.boolean().default(true).meta({ label: 'sea backdrop' }),
  /** Grid cells per tile of the sea backdrop. */
  seaTile: z.number().int().min(4).max(128).default(32).meta({ label: 'sea tile', step: 1 }),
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

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)
const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const smin = (a: number, b: number, k: number): number => {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}

// ---------------------------------------------------------------------------------------------

/** Ring between `inner` and `outer` units around [0, sx] × [0, sz], split into `cell`-sized quads. */
export function seaRing(sx: number, sz: number, inner: number, outer: number, cell: number): SurfaceRect[] {
  const a = -outer
  const b = -inner
  return [
    [a, a, sx + outer, b, cell],
    [a, sz + inner, sx + outer, sz + outer, cell],
    [a, b, b, sz + inner, cell],
    [sx + inner, b, sx + outer, sz + inner, cell],
  ]
}

/** Cut rects into tiles of at most `cells` grid cells a side (drawn and hidden one by one). */
export function tileRects(rects: readonly SurfaceRect[], cells: number): SurfaceRect[] {
  const out: SurfaceRect[] = []
  for (const [x0, z0, x1, z1, cell = 1] of rects) {
    const size = cell * cells
    for (let z = z0; z < z1; z += size) for (let x = x0; x < x1; x += size) out.push([x, z, Math.min(x1, x + size), Math.min(z1, z + size), cell])
  }
  return out
}

/** Height of the sea bed surface outside the world (matches the in-world floor near the edge). */
export function seaBedY(sea: number, cfg: Config): number {
  return Math.max(1, sea - cfg.island.oceanDepth - 1)
}

/** Where one stands on a land level: the ground, or `height` blocks higher. The sea is level with the ground. */
export function groundOfTier(ground: number, tier: number, height: number): number {
  return ground + Math.min(1, Math.max(0, tier)) * height
}

/** BFS distance (in 4-connected cells) from every cell to the nearest ocean cell. */
function computeOceanDistance(t: TerrainData, sizeX: number, sizeZ: number): Int16Array {
  const dist = t.oceanDistance
  dist.fill(-1)
  const queue: number[] = []
  for (let i = 0; i < dist.length; i++) {
    if (!t.land[i]) {
      dist[i] = 0
      queue.push(i)
    }
  }
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head]!
    const x = i % sizeX
    const z = (i / sizeX) | 0
    const next = dist[i]! + 1
    for (const [dx, dz] of NEIGHBOURS) {
      const nx = x + dx
      const nz = z + dz
      if (nx < 0 || nz < 0 || nx >= sizeX || nz >= sizeZ) continue
      const j = nx + nz * sizeX
      if (dist[j] !== -1) continue
      dist[j] = next
      queue.push(j)
    }
  }
  return dist
}

export function shape(ctx: WorldGenContext, cfg: Config): void {
  const { sizeX, sizeZ } = ctx
  const n = sizeX * sizeZ
  const tier = new Int8Array(n)
  const archRng = ctx.rng('archetype')
  const elevRng = ctx.rng('elevation')
  const coast = ctx.noise('coast')
  const coast2 = ctx.noise('coast-detail')
  const coast3 = ctx.noise('coast-fine')
  const warpX = ctx.noise('coast-warp-x')
  const warpZ = ctx.noise('coast-warp-z')
  const tierNoise = ctx.noise('tiers')
  const tierDetail = ctx.noise('tiers-detail')
  const floorNoise = ctx.noise('ocean-floor')
  const cx = sizeX / 2
  const cz = sizeZ / 2
  const half = Math.min(sizeX, sizeZ) / 2
  const { size, coastNoise, coastScale, oceanDepth, variety: shapeVariety } = cfg.island
  const tiers = cfg.tiers.count

  archRng()
  archRng()
  const archetype = ISLAND_ARCHETYPES[Math.floor(archRng() * ISLAND_ARCHETYPES.length)]!
  const angle = archRng() * Math.PI * 2
  const phase = archRng() * Math.PI * 2
  const lobes = archRng() < 0.5 ? 3 : 4
  const classicAspect = 0.9 + archRng() * 0.22
  const cosA = Math.cos(angle)
  const sinA = Math.sin(angle)

  elevRng()
  elevRng()
  const elevation = ELEVATION_LAYOUTS[Math.floor(elevRng() * ELEVATION_LAYOUTS.length)]!
  const elevAngle = elevRng() * Math.PI * 2
  const elevPhase = elevRng() * Math.PI * 2
  const elevCos = Math.cos(elevAngle)
  const elevSin = Math.sin(elevAngle)
  const ridgeOff = (elevRng() - 0.5) * 0.34
  const bluffSectors = elevRng() < 0.5 ? 1 : 2

  // 1. Archetype-shaped radial coordinate with 2D domain warp and 3-octave coast wobble.
  const r = new Float32Array(n).fill(Infinity)
  for (let z = 0; z < sizeZ; z++) {
    for (let x = 0; x < sizeX; x++) {
      const px = (x + 0.5 - cx) / half
      const pz = (z + 0.5 - cz) / half
      const d = Math.hypot(px, pz)
      if (d >= MAX_LAND_RADIUS) continue // a ring of sea always stays inside the world

      const rx = px * cosA + pz * sinA
      const rz = -px * sinA + pz * cosA
      const theta = Math.atan2(pz, px)

      let shaped = d
      if (shapeVariety > 0) {
        let aDist = d
        if (archetype === 'classic') {
          const ell = Math.hypot(rx / classicAspect, rz * classicAspect)
          const coves = 1 + 0.08 * Math.cos(2 * (theta - angle) + phase) + 0.05 * Math.sin(3 * theta - phase)
          aDist = ell / Math.max(0.5, coves)
        } else if (archetype === 'crescent') {
          // Sheltered sea bay carving into one side, leaving two flanking capes.
          const bayDx = rx - 0.42
          const bayDz = rz
          const bay = Math.exp(-(bayDx * bayDx + bayDz * bayDz) / (2 * 0.28 * 0.28))
          const horns = Math.hypot(rx * 1.05, rz / 1.18)
          aDist = horns + 0.42 * bay
        } else if (archetype === 'peninsula') {
          const mod = 1 + 0.16 * Math.cos(lobes * (theta - angle)) + 0.07 * Math.sin((lobes - 1) * theta + phase)
          aDist = d / Math.max(0.45, mod)
        } else if (archetype === 'twin') {
          // Two offset lobes smoothly joined by a central walkable isthmus.
          const d1 = Math.hypot((rx - 0.26) * 1.08, (rz - 0.06 * Math.sin(phase)) * 1.12)
          const d2 = Math.hypot((rx + 0.26) * 1.08, (rz + 0.06 * Math.sin(phase)) * 1.12)
          aDist = smin(d1, d2, 0.28)
        } else {
          // 'long': elongated silhouette with gentle asymmetric bays.
          const ell = Math.hypot(rx / 1.32, rz * 1.16)
          const bays = 1 + 0.09 * Math.sin(3 * (theta - angle) + phase)
          aDist = ell / Math.max(0.55, bays)
        }
        shaped = d + (aDist - d) * shapeVariety
      }

      // 2-component domain warp + 3-octave wobble for organic coves and headlands.
      const wx = x + warpX(x * coastScale * 0.7, z * coastScale * 0.7) * 5.5
      const wz = z + warpZ(x * coastScale * 0.7 + 19.3, z * coastScale * 0.7 - 11.7) * 5.5
      const wobble =
        1 +
        coast(wx * coastScale, wz * coastScale) * coastNoise +
        coast2(wx * coastScale * 2.7, wz * coastScale * 2.7) * coastNoise * 0.34 +
        coast3(wx * coastScale * 5.8, wz * coastScale * 5.8) * coastNoise * 0.14
      r[ctx.index(x, z)] = shaped / Math.max(0.25, wobble)
    }
  }

  // 2. Pick the threshold that gives the requested land area — consistent for every seed.
  const threshold = quantile(r, size)
  let land: Uint8Array = new Uint8Array(n)
  for (let i = 0; i < n; i++) if (r[i]! < threshold) land[i] = 1

  // 3. Exactly one island: drop detached islets, fill enclosed lagoons (ponds/rivers come later).
  land = keepLargestComponent(land, sizeX, sizeZ)
  fillEnclosedWater(land, sizeX, sizeZ)

  // 4. Varied terrace/elevation layouts blended with classic inland bias.
  const rise = new Float32Array(n).fill(Infinity)
  const elevVariety = cfg.tiers.variety
  for (let z = 0; z < sizeZ; z++) {
    for (let x = 0; x < sizeX; x++) {
      const i = ctx.index(x, z)
      if (land[i]) {
        const px = (x + 0.5 - cx) / half
        const pz = (z + 0.5 - cz) / half
        const ex = px * elevCos + pz * elevSin
        const ez = -px * elevSin + pz * elevCos
        const inland = clamp(1 - r[i]! / threshold, 0, 1)
        const nBase = (tierNoise(x * cfg.tiers.scale, z * cfg.tiers.scale) * 0.5 + 0.5) * 0.72
        const nFine = (tierDetail(x * cfg.tiers.scale * 2.3 + 9.7, z * cfg.tiers.scale * 2.3 - 5.1) * 0.5 + 0.5) * 0.22
        const classic = nBase + nFine + inland * cfg.tiers.inlandBias + cfg.tiers.offset

        let varied = classic
        if (elevVariety > 0) {
          const coastTaper = smoothstep(0.03, 0.26, inland)
          const shoreMargin = -0.35 * (1 - smoothstep(0.02, 0.22, inland))
          if (elevation === 'highland') {
            // Sweeping inland highland amphitheater on one side, wide sunny lowland and beaches all round.
            const side = clamp((ex + 0.35) / 1.15, 0, 1)
            varied = nBase * 0.85 + nFine + side * 0.95 * coastTaper + inland * 0.45 + shoreMargin + cfg.tiers.offset - 0.05
          } else if (elevation === 'twin_hills') {
            // Two distinct inland terrace hills flanking a lowland valley.
            const g1 = Math.exp(-((ex - 0.34) ** 2 + (ez - 0.08 * Math.sin(elevPhase)) ** 2) / (2 * 0.24 * 0.24))
            const g2 = Math.exp(-((ex + 0.34) ** 2 + (ez + 0.08 * Math.sin(elevPhase)) ** 2) / (2 * 0.24 * 0.24))
            const valley = Math.exp(-(ex * ex) / (2 * 0.12 * 0.12))
            varied = nBase * 0.7 + nFine + (Math.max(g1, g2) * 1.15 - valley * 0.4) * coastTaper + inland * 0.25 + shoreMargin + cfg.tiers.offset
          } else if (elevation === 'ridge') {
            // Elongated inland spine ridge offset from center with a broad buildable meadow beside it.
            const off = ez - ridgeOff - 0.12 * Math.sin(ex * 3.1 + elevPhase)
            const ridge = Math.exp(-(off * off) / (2 * 0.17 * 0.17)) * smoothstep(0.85, 0.25, Math.abs(ex))
            varied = nBase * 0.65 + nFine + ridge * 1.1 * coastTaper + inland * 0.3 + shoreMargin + cfg.tiers.offset
          } else if (elevation === 'coastal_bluffs') {
            // Terraces reach straight into the sea along 1–2 headland sectors; rest stays open and low.
            const theta = Math.atan2(pz, px)
            const sector = Math.max(0, Math.cos(bluffSectors * (theta - elevAngle))) ** 2
            const bluff = sector * smoothstep(0.12, 0.48, Math.hypot(px, pz))
            varied = nBase * 0.72 + nFine + bluff * 1.15 + inland * 0.15 + cfg.tiers.offset
          } else {
            // 'clusters': distinct smaller inland mesa/plateau clusters with meadows weaving between them.
            const m = tierNoise(x * cfg.tiers.scale * 1.55 + 27.3, z * cfg.tiers.scale * 1.55 - 14.9) * 0.5 + 0.5
            const m2 = tierDetail(x * cfg.tiers.scale * 2.1 - 11.4, z * cfg.tiers.scale * 2.1 + 8.2) * 0.5 + 0.5
            varied = (m * 0.9 + m2 * 0.4) * coastTaper + inland * 0.55 + shoreMargin + cfg.tiers.offset - 0.08
          }
        }
        const v = classic + (varied - classic) * elevVariety
        rise[i] = v
        tier[i] = Math.max(0, Math.min(tiers - 1, Math.floor(v * tiers)))
      } else {
        tier[i] = -1
        // Varied sea floor, flattening towards the world edge to meet the sea bed around the world.
        const edgeDist = Math.min(x, z, sizeX - 1 - x, sizeZ - 1 - z)
        const vary = Math.min(1, edgeDist / 8)
        const depth = oceanDepth + 1 + Math.round(floorNoise(x * 0.08, z * 0.08) * 1.2 * vary)
        ctx.heightMap[i] = Math.max(1, ctx.sea - depth)
        ctx.waterMap[i] = ctx.sea
      }
    }
  }

  let landArea = 0
  for (let i = 0; i < n; i++) if (land[i]) landArea++

  // Raised land one can't just walk onto: keep enough ground level for village life.
  if (ctx.tier > cfg.paths.step) {
    const cut = quantile(rise, (cfg.tiers.lowShare * landArea) / n)
    for (let i = 0; i < n; i++) if (land[i] && rise[i]! < cut) tier[i] = 0
  }

  // Majority filter: removes 1-block bumps and pits so cliffs form clean terraces.
  for (let pass = 0; pass < cfg.tiers.smoothing; pass++) {
    const copy = tier.slice()
    for (let z = 1; z < sizeZ - 1; z++) {
      for (let x = 1; x < sizeX - 1; x++) {
        const i = ctx.index(x, z)
        if (!land[i]) continue
        const counts = new Map<number, number>()
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            const t = copy[ctx.index(x + dx, z + dz)]!
            if (t >= 0) counts.set(t, (counts.get(t) ?? 0) + 1)
          }
        }
        let best = copy[i]!
        let bestCount = 0
        for (const [t, c] of counts) if (c > bestCount || (c === bestCount && t < best)) [best, bestCount] = [t, c]
        if (bestCount >= 5) tier[i] = best
      }
    }
  }

  // Drop tiny isolated terrace specks (< 12 cells) so cliffs read as clean plateaus.
  if (tiers >= 2) {
    dropSmallTierComponents(land, tier, sizeX, sizeZ, 1, 0, 12)
    ensureHighlandPresence(land, tier, rise, sizeX, sizeZ)
    ensureLowShare(land, tier, rise, 0.56)
    ensureMainLowland(land, tier, sizeX, sizeZ, Math.ceil(landArea * 0.55))
  }

  let area = 0
  for (let i = 0; i < n; i++) {
    if (!land[i]) continue
    area++
    ctx.heightMap[i] = groundOfTier(ctx.ground, tier[i]!, ctx.tier)
  }
  const terrain: TerrainData = {
    land,
    tier,
    river: new Uint8Array(n),
    oceanDistance: new Int16Array(n),
    landFraction: area / n,
    archetype,
    elevation,
    waterfalls: 0,
  }
  computeOceanDistance(terrain, sizeX, sizeZ)
  ctx.data.terrain = terrain
}

/** Drop 4-connected regions of `fromTier` smaller than `minSize`, converting them to `toTier`. */
function dropSmallTierComponents(land: Uint8Array, tier: Int8Array, sizeX: number, sizeZ: number, fromTier: number, toTier: number, minSize: number): void {
  const seen = new Uint8Array(land.length)
  for (let i = 0; i < land.length; i++) {
    if (!land[i] || seen[i] || tier[i] !== fromTier) continue
    const queue = [i]
    seen[i] = 1
    for (let head = 0; head < queue.length; head++) {
      const c = queue[head]!
      const x = c % sizeX
      const z = (c / sizeX) | 0
      for (const [dx, dz] of NEIGHBOURS) {
        const nx = x + dx
        const nz = z + dz
        if (nx < 0 || nz < 0 || nx >= sizeX || nz >= sizeZ) continue
        const j = nx + nz * sizeX
        if (!seen[j] && land[j] && tier[j] === fromTier) {
          seen[j] = 1
          queue.push(j)
        }
      }
    }
    if (queue.length < minSize) {
      for (const c of queue) tier[c] = toTier
    }
  }
}

/** If smoothing wiped out raised land, promote a clean cluster around the highest rise cell. */
function ensureHighlandPresence(land: Uint8Array, tier: Int8Array, rise: Float32Array, sizeX: number, sizeZ: number): void {
  let high = 0
  let bestIdx = -1
  let bestRise = -Infinity
  for (let i = 0; i < land.length; i++) {
    if (!land[i]) continue
    if (tier[i] === 1) high++
    if (rise[i]! > bestRise) {
      bestRise = rise[i]!
      bestIdx = i
    }
  }
  if (high >= 60 || bestIdx < 0) return
  const seen = new Uint8Array(land.length)
  const candidates: number[] = [bestIdx]
  seen[bestIdx] = 1
  for (let head = 0; head < candidates.length && candidates.length < 150; head++) {
    const c = candidates[head]!
    const x = c % sizeX
    const z = (c / sizeX) | 0
    for (const [dx, dz] of NEIGHBOURS) {
      const nx = x + dx
      const nz = z + dz
      if (nx < 1 || nz < 1 || nx >= sizeX - 1 || nz >= sizeZ - 1) continue
      const j = nx + nz * sizeX
      if (!seen[j] && land[j]) {
        seen[j] = 1
        candidates.push(j)
      }
    }
  }
  for (const c of candidates) tier[c] = 1
}

/** Ensure at least `minLowShare` of land remains on tier 0 after smoothing. */
function ensureLowShare(land: Uint8Array, tier: Int8Array, rise: Float32Array, minLowShare: number): void {
  const highCells: number[] = []
  let area = 0
  for (let i = 0; i < land.length; i++) {
    if (!land[i]) continue
    area++
    if (tier[i] === 1) highCells.push(i)
  }
  const low = area - highCells.length
  const need = Math.ceil(area * minLowShare) - low
  if (need <= 0) return
  highCells.sort((a, b) => rise[a]! - rise[b]!)
  for (let k = 0; k < Math.min(need, highCells.length); k++) tier[highCells[k]!] = 0
}

/** If a ridge/terrace split the lowland in two, carve a 4-block saddle pass linking the largest regions. */
function ensureMainLowland(land: Uint8Array, tier: Int8Array, sizeX: number, sizeZ: number, targetSize: number): void {
  for (let iter = 0; iter < 4; iter++) {
    const label = new Int32Array(land.length).fill(-1)
    const comps: number[][] = []
    for (let i = 0; i < land.length; i++) {
      if (!land[i] || tier[i] !== 0 || label[i] !== -1) continue
      const id = comps.length
      const q = [i]
      label[i] = id
      for (let head = 0; head < q.length; head++) {
        const c = q[head]!
        const x = c % sizeX
        const z = (c / sizeX) | 0
        for (const [dx, dz] of NEIGHBOURS) {
          const nx = x + dx
          const nz = z + dz
          if (nx < 0 || nz < 0 || nx >= sizeX || nz >= sizeZ) continue
          const j = nx + nz * sizeX
          if (label[j] === -1 && land[j] && tier[j] === 0) {
            label[j] = id
            q.push(j)
          }
        }
      }
      comps.push(q)
    }
    if (comps.length <= 1) return
    comps.sort((a, b) => b.length - a.length)
    if (comps[0]!.length >= targetSize) return
    // Sample up to 60 boundary-ish cells from each of the top two lowland components to find the shortest gap.
    const a = comps[0]!
    const b = comps[1]!
    const stepA = Math.max(1, Math.floor(a.length / 80))
    const stepB = Math.max(1, Math.floor(b.length / 80))
    let bestD = Infinity
    let pA = a[0]!
    let pB = b[0]!
    for (let ia = 0; ia < a.length; ia += stepA) {
      const ca = a[ia]!
      const ax = ca % sizeX
      const az = (ca / sizeX) | 0
      for (let ib = 0; ib < b.length; ib += stepB) {
        const cb = b[ib]!
        const bx = cb % sizeX
        const bz = (cb / sizeX) | 0
        const d = (ax - bx) ** 2 + (az - bz) ** 2
        if (d < bestD) {
          bestD = d
          pA = ca
          pB = cb
        }
      }
    }
    const ax = pA % sizeX
    const az = (pA / sizeX) | 0
    const bx = pB % sizeX
    const bz = (pB / sizeX) | 0
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) * 1.5))
    for (let s = 0; s <= steps; s++) {
      const t = s / steps
      const cx = Math.round(ax + (bx - ax) * t)
      const cz = Math.round(az + (bz - az) * t)
      for (let dz = -2; dz <= 2; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (dx * dx + dz * dz > 5) continue
          const nx = cx + dx
          const nz = cz + dz
          if (nx < 0 || nz < 0 || nx >= sizeX || nz >= sizeZ) continue
          const j = nx + nz * sizeX
          if (land[j]) tier[j] = 0
        }
      }
    }
  }
}

/** Land never reaches beyond this fraction of the half-size, so the island is always surrounded by sea. */
export const MAX_LAND_RADIUS = 0.9

/** Value below which `fraction` of ALL cells lie (Infinity-valued cells count as above). */
export function quantile(values: Float32Array, fraction: number): number {
  const finite = Array.from(values)
    .filter(Number.isFinite)
    .sort((a, b) => a - b)
  if (!finite.length) return 0
  const k = Math.floor(Math.max(0, Math.min(1, fraction)) * values.length)
  if (k >= finite.length) return finite[finite.length - 1]! + 1e-6
  return finite[k]!
}

const NEIGHBOURS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const

/** Flood fill from `starts` over cells where `pass(i)` is true; returns visited flags. */
function flood(sizeX: number, sizeZ: number, starts: number[], pass: (i: number) => boolean): Uint8Array {
  const seen = new Uint8Array(sizeX * sizeZ)
  const queue: number[] = []
  for (const s of starts) if (pass(s) && !seen[s]) ((seen[s] = 1), queue.push(s))
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head]!
    const x = i % sizeX
    const z = (i / sizeX) | 0
    for (const [dx, dz] of NEIGHBOURS) {
      const nx = x + dx
      const nz = z + dz
      if (nx < 0 || nz < 0 || nx >= sizeX || nz >= sizeZ) continue
      const j = nx + nz * sizeX
      if (!seen[j] && pass(j)) ((seen[j] = 1), queue.push(j))
    }
  }
  return seen
}

/** Keep only the biggest 4-connected piece of land. */
export function keepLargestComponent(land: Uint8Array, sizeX: number, sizeZ: number): Uint8Array {
  const label = new Int32Array(land.length).fill(-1)
  let best = -1
  let bestSize = 0
  let next = 0
  for (let i = 0; i < land.length; i++) {
    if (!land[i] || label[i] !== -1) continue
    const comp = flood(sizeX, sizeZ, [i], (j) => land[j] === 1 && label[j] === -1)
    let count = 0
    for (let j = 0; j < comp.length; j++) if (comp[j]) ((label[j] = next), count++)
    if (count > bestSize) [best, bestSize] = [next, count]
    next++
  }
  const out = new Uint8Array(land.length)
  for (let i = 0; i < land.length; i++) if (label[i] === best) out[i] = 1
  return out
}

/** Water not connected to the world border becomes land (lagoons inside the island). */
export function fillEnclosedWater(land: Uint8Array, sizeX: number, sizeZ: number): void {
  const border: number[] = []
  for (let x = 0; x < sizeX; x++) border.push(x, x + (sizeZ - 1) * sizeX)
  for (let z = 0; z < sizeZ; z++) border.push(z * sizeX, sizeX - 1 + z * sizeX)
  const sea = flood(sizeX, sizeZ, border, (i) => !land[i])
  for (let i = 0; i < land.length; i++) if (!land[i] && !sea[i]) land[i] = 1
}

/** Carve a disc of river/pond around (x, z): bed one below the reference ground, water up to the brim
 * (the liquid surface is drawn a little lower, so it sits just under the grass). */
export const WATER_RIVER = 1
export const WATER_POND = 2

export function carve(ctx: WorldGenContext, x: number, z: number, r: number, ground: number, kind = WATER_RIVER, onlyTier?: number): void {
  const t = td(ctx)
  const bed = ground - 1
  const ri = Math.ceil(r)
  for (let dz = -ri; dz <= ri; dz++) {
    for (let dx = -ri; dx <= ri; dx++) {
      if (dx * dx + dz * dz > r * r + 0.3) continue
      const px = Math.round(x) + dx
      const pz = Math.round(z) + dz
      if (px < 1 || pz < 1 || px >= ctx.sizeX - 1 || pz >= ctx.sizeZ - 1) continue
      const i = ctx.index(px, pz)
      if (!t.land[i]) continue
      if (onlyTier !== undefined && t.tier[i] !== onlyTier) continue
      // Never undermine an existing higher highland river cell (would leave deep/floating water).
      if (t.river[i]! > 0 && ctx.waterMap[i]! > bed + 1) continue
      if (onlyTier === undefined && ctx.heightMap[i]! < bed) continue // already lower (e.g. a lower terrace)
      ctx.heightMap[i] = bed
      ctx.waterMap[i] = Math.max(ctx.waterMap[i]!, bed + 1)
      if (!t.river[i]) t.river[i] = kind
    }
  }
}

/** Carve a single column at a specific ground height (for clean waterfall lips). */
function carveCell(ctx: WorldGenContext, px: number, pz: number, ground: number, kind = WATER_RIVER): void {
  const t = td(ctx)
  if (px < 1 || pz < 1 || px >= ctx.sizeX - 1 || pz >= ctx.sizeZ - 1) return
  const i = ctx.index(px, pz)
  if (!t.land[i]) return
  const bed = ground - 1
  if (t.river[i]! > 0 && ctx.waterMap[i]! !== bed + 1) return
  ctx.heightMap[i] = bed
  ctx.waterMap[i] = bed + 1
  if (!t.river[i]) t.river[i] = kind
}

/** Check if any cell within Chebyshev distance `rad` holds highland river water above `ctx.ground`. */
function nearHighlandRiver(ctx: WorldGenContext, t: TerrainData, px: number, pz: number, rad = 2): boolean {
  for (let dz = -rad; dz <= rad; dz++) {
    const z = pz + dz
    if (z < 0 || z >= ctx.sizeZ) continue
    for (let dx = -rad; dx <= rad; dx++) {
      const x = px + dx
      if (x < 0 || x >= ctx.sizeX) continue
      const j = ctx.index(x, z)
      if (t.river[j] === WATER_RIVER && ctx.waterMap[j]! > ctx.ground) return true
    }
  }
  return false
}

/** Take raised land within `r` of (x, z) down to the ground, never erasing rivers or waterfall cliff lips. */
function lower(ctx: WorldGenContext, x: number, z: number, r: number): void {
  const t = td(ctx)
  const ri = Math.ceil(r)
  for (let dz = -ri; dz <= ri; dz++)
    for (let dx = -ri; dx <= ri; dx++) {
      if (dx * dx + dz * dz > r * r) continue
      const px = x + dx
      const pz = z + dz
      if (px < 0 || pz < 0 || px >= ctx.sizeX || pz >= ctx.sizeZ) continue
      const i = ctx.index(px, pz)
      if (!t.land[i] || t.tier[i]! <= 0 || t.river[i]! > 0) continue
      if (nearHighlandRiver(ctx, t, px, pz, 2)) continue
      t.tier[i] = 0
      ctx.heightMap[i] = ctx.ground
    }
}

/** BFS distance (4-connected) from every land cell to the nearest tier-0 cell. */
function computeLowlandDistance(t: TerrainData, sizeX: number, sizeZ: number): Int16Array {
  const dist = new Int16Array(sizeX * sizeZ).fill(-1)
  const queue: number[] = []
  for (let i = 0; i < dist.length; i++) {
    if (t.tier[i] === 0) {
      dist[i] = 0
      queue.push(i)
    }
  }
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head]!
    const x = i % sizeX
    const z = (i / sizeX) | 0
    const next = dist[i]! + 1
    for (const [dx, dz] of NEIGHBOURS) {
      const nx = x + dx
      const nz = z + dz
      if (nx < 0 || nz < 0 || nx >= sizeX || nz >= sizeZ) continue
      const j = nx + nz * sizeX
      if (dist[j] !== -1) continue
      dist[j] = next
      queue.push(j)
    }
  }
  return dist
}

/** Smooth heading toward decreasing values of a scalar distance map, falling back to outward. */
function gradientHeading(dist: Int16Array, sizeX: number, sizeZ: number, xi: number, zi: number, fallback: number): number {
  const sample = (x: number, z: number) => {
    const cx = clamp(x, 0, sizeX - 1)
    const cz = clamp(z, 0, sizeZ - 1)
    const v = dist[cx + cz * sizeX]!
    return v < 0 ? 999 : v
  }
  const gx = sample(xi + 2, zi) - sample(xi - 2, zi)
  const gz = sample(xi, zi + 2) - sample(xi, zi - 2)
  if (Math.hypot(gx, gz) < 0.25) return fallback
  return Math.atan2(-gz, -gx)
}

/** Check that a square of radius `rad` around (cx, cz) is entirely on `wantTier` with no river. */
function isSolidTierPatch(t: TerrainData, sizeX: number, sizeZ: number, cx: number, cz: number, rad: number, wantTier: number): boolean {
  for (let dz = -rad; dz <= rad; dz++) {
    for (let dx = -rad; dx <= rad; dx++) {
      if (dx * dx + dz * dz > rad * rad + 0.5) continue
      const x = cx + dx
      const z = cz + dz
      if (x < 2 || z < 2 || x >= sizeX - 2 || z >= sizeZ - 2) return false
      const i = x + z * sizeX
      if (!t.land[i] || t.tier[i] !== wantTier || t.river[i]) return false
    }
  }
  return true
}

export function rivers(ctx: WorldGenContext, cfg: Config): void {
  const t = td(ctx)
  const { sizeX, sizeZ } = ctx
  const rng = ctx.rng('rivers')
  const meander = ctx.noise('meander')
  const widthNoise = ctx.noise('river-width')
  const cx = sizeX / 2
  const cz = sizeZ / 2
  const baseR = cfg.rivers.width / 2
  const oceanDist = t.oceanDistance[0] === 0 ? t.oceanDistance : computeOceanDistance(t, sizeX, sizeZ)
  const hasHighland = t.tier.some((v) => v === 1)
  const lowDist = hasHighland ? computeLowlandDistance(t, sizeX, sizeZ) : null
  const highGround = groundOfTier(ctx.ground, 1, ctx.tier)
  const sources: Array<{ x: number; z: number }> = []
  t.waterfalls = 0

  for (let k = 0; k < cfg.rivers.count; k++) {
    let sx = cx
    let sz = cz
    let onHighland = false
    let found = false

    // First river (and occasionally a distant second river) starts on raised land to carve waterfalls.
    if (cfg.rivers.highland && hasHighland && lowDist && (k === 0 || (k === 1 && rng() < 0.4))) {
      for (let tries = 0; tries < 400; tries++) {
        const x = 6 + Math.floor(rng() * (sizeX - 12))
        const z = 6 + Math.floor(rng() * (sizeZ - 12))
        const i = ctx.index(x, z)
        if (!t.land[i] || t.tier[i] !== 1 || oceanDist[i]! < 10) continue
        if (sources.some((s) => Math.hypot(s.x - x, s.z - z) < 22)) continue
        if (!isSolidTierPatch(t, sizeX, sizeZ, x, z, 3, 1)) continue
        sx = x
        sz = z
        onHighland = true
        found = true
        break
      }
      // Relaxed highland fallback if the island has a slim ridge/bluff.
      if (!found && k === 0) {
        for (let tries = 0; tries < 300; tries++) {
          const x = 5 + Math.floor(rng() * (sizeX - 10))
          const z = 5 + Math.floor(rng() * (sizeZ - 10))
          const i = ctx.index(x, z)
          if (!t.land[i] || t.tier[i] !== 1 || oceanDist[i]! < 8) continue
          if (!isSolidTierPatch(t, sizeX, sizeZ, x, z, 2, 1)) continue
          sx = x
          sz = z
          onHighland = true
          found = true
          break
        }
      }
    }

    if (!found) {
      for (let tries = 0; tries < 300; tries++) {
        const a = rng() * Math.PI * 2
        const d = (0.08 + rng() * 0.25) * Math.min(sizeX, sizeZ)
        const x = Math.floor(cx + Math.cos(a) * d)
        const z = Math.floor(cz + Math.sin(a) * d)
        if (x < 3 || z < 3 || x >= sizeX - 3 || z >= sizeZ - 3) continue
        const i = ctx.index(x, z)
        if (t.tier[i] !== 0 || t.river[i]) continue
        if (sources.some((s) => Math.hypot(s.x - x, s.z - z) < 16)) continue
        sx = x
        sz = z
        break
      }
    }
    sources.push({ x: sx, z: sz })

    if (onHighland) {
      // Carve a small highland spring pool solely on tier 1.
      carve(ctx, sx, sz, baseR * 1.25, highGround, WATER_RIVER, 1)
    }

    let x = sx
    let z = sz
    let prevXi = Math.round(x)
    let prevZi = Math.round(z)
    let dropped = !onHighland
    let stepsSinceDrop = dropped ? 99 : 0
    let heading = Math.atan2(sz - cz, sx - cx) + (rng() - 0.5)
    // Keep inland crossing width safely under maxBridge so connect() always bridges cleanly.
    const maxInlandR = Math.max(baseR, (cfg.paths.maxBridge - 3) * 0.5)
    const tierAhead = (ang: number, dist = 3): number => {
      const ax = clamp(Math.round(x + Math.cos(ang) * dist), 0, sizeX - 1)
      const az = clamp(Math.round(z + Math.sin(ang) * dist), 0, sizeZ - 1)
      return t.tier[ctx.index(ax, az)]!
    }

    for (let step = 0; step < sizeX * 3; step++) {
      const xi = Math.round(x)
      const zi = Math.round(z)
      if (xi < 1 || zi < 1 || xi >= sizeX - 1 || zi >= sizeZ - 1) break
      const i = ctx.index(xi, zi)
      if (!t.land[i]) break

      const distSea = oceanDist[i]!
      const wMod = 0.85 + (widthNoise(x * 0.08 + k * 17.3, z * 0.08 - k * 9.1) * 0.5 + 0.5) * 0.3
      const estuaryBoost = dropped ? cfg.rivers.estuary * smoothstep(7, 1, distSea) : 0
      const curR = Math.min(dropped && distSea <= 6 ? baseR + estuaryBoost : maxInlandR, baseR * wMod + estuaryBoost)

      if (!dropped) {
        if (t.tier[i] === 1) {
          // Stay cleanly on raised land without lowering the cliff lip or carving floating water.
          carve(ctx, xi, zi, Math.max(0.75, baseR * 0.9), highGround, WATER_RIVER, 1)
          prevXi = xi
          prevZi = zi
          const toLow = lowDist ? gradientHeading(lowDist, sizeX, sizeZ, xi, zi, heading) : heading
          heading = toLow + meander(x * 0.055 + k * 31.7, z * 0.055) * cfg.rivers.meander * 0.65
          x += Math.cos(heading)
          z += Math.sin(heading)
          continue
        }
        // Transitioned from highland (tier 1) to lowland (tier 0): carve a clean waterfall lip + plunge pool!
        dropped = true
        stepsSinceDrop = 0
        t.waterfalls = (t.waterfalls ?? 0) + 1
        // Ensure 4-adjacency across diagonal crossings so the waterfall curtain always connects.
        if (xi !== prevXi && zi !== prevZi) {
          const bridgeA = ctx.index(xi, prevZi)
          if (t.land[bridgeA] && t.tier[bridgeA] === 1) carveCell(ctx, xi, prevZi, highGround, WATER_RIVER)
          else carveCell(ctx, prevXi, zi, t.tier[ctx.index(prevXi, zi)] === 1 ? highGround : ctx.ground, WATER_RIVER)
        }
        carveCell(ctx, prevXi, prevZi, highGround, WATER_RIVER)
        carveCell(ctx, xi, zi, ctx.ground, WATER_RIVER)
        // Widen the waterfall lip to 2 cells if a perpendicular neighbor forms a matching highland→lowland drop.
        const stepDx = Math.sign(xi - prevXi)
        const stepDz = Math.sign(zi - prevZi)
        const pxA = stepDx !== 0 ? 0 : 1
        const pzA = stepDz !== 0 ? 0 : 1
        for (const sign of [1, -1]) {
          const lipX = prevXi + pxA * sign
          const lipZ = prevZi + pzA * sign
          const baseX = xi + pxA * sign
          const baseZ = zi + pzA * sign
          if (lipX < 1 || lipZ < 1 || lipX >= sizeX - 1 || lipZ >= sizeZ - 1) continue
          if (baseX < 1 || baseZ < 1 || baseX >= sizeX - 1 || baseZ >= sizeZ - 1) continue
          const li = ctx.index(lipX, lipZ)
          const bi = ctx.index(baseX, baseZ)
          if (t.land[li] && t.tier[li] === 1 && t.land[bi] && t.tier[bi] === 0) {
            carveCell(ctx, lipX, lipZ, highGround, WATER_RIVER)
            carveCell(ctx, baseX, baseZ, ctx.ground, WATER_RIVER)
            break
          }
        }
        carve(ctx, xi, zi, Math.max(baseR * 1.35, 1.5), ctx.ground, WATER_RIVER, 0)
      } else {
        stepsSinceDrop++
        // Preserve the dramatic cliff behind the waterfall for the first few steps after plunging.
        if (stepsSinceDrop > 4) {
          lower(ctx, xi, zi, curR + Math.min(cfg.rivers.valley, 2))
        }
        carve(ctx, xi, zi, curR, ctx.ground, WATER_RIVER, stepsSinceDrop <= 4 ? 0 : undefined)
      }

      prevXi = xi
      prevZi = zi
      const outward = Math.atan2(z - cz, x - cx)
      const seaPull = distSea <= 14 ? gradientHeading(oceanDist, sizeX, sizeZ, xi, zi, outward) : outward
      let nextHeading = seaPull + meander(x * 0.05 + k * 31.7, z * 0.05) * cfg.rivers.meander
      // Gently steer lowland rivers around raised cliffs so they wind through natural valleys.
      if (stepsSinceDrop > 4 && tierAhead(nextHeading, 3) === 1) {
        const left = nextHeading + Math.PI / 3
        const right = nextHeading - Math.PI / 3
        if (tierAhead(left, 3) === 0) nextHeading = left
        else if (tierAhead(right, 3) === 0) nextHeading = right
      }
      heading = nextHeading
      x += Math.cos(heading)
      z += Math.sin(heading)
    }
  }
}

/** Carve an organic multi-lobed pond (2–3 overlapping sub-lobes + subtle edge wobble). */
function carveOrganicPond(ctx: WorldGenContext, cx: number, cz: number, baseR: number, ground: number, tier: number, rng: () => number): void {
  const t = td(ctx)
  const lobeCount = 2 + (rng() < 0.55 ? 1 : 0)
  const lobes: Array<{ ox: number; oz: number; r: number }> = [{ ox: 0, oz: 0, r: Math.max(1.5, baseR * (0.78 + rng() * 0.2)) }]
  const baseAngle = rng() * Math.PI * 2
  for (let k = 1; k < lobeCount; k++) {
    const a = baseAngle + ((k - 1) * Math.PI * 2) / (lobeCount - 1) + (rng() - 0.5) * 0.9
    const dist = baseR * (0.38 + rng() * 0.32)
    lobes.push({
      ox: Math.cos(a) * dist,
      oz: Math.sin(a) * dist,
      r: Math.max(1.5, baseR * (0.68 + rng() * 0.32)),
    })
  }
  const wobblePhase = rng() * Math.PI * 2
  const maxExt = Math.ceil(baseR * 1.9)
  const bed = ground - 1
  for (let dz = -maxExt; dz <= maxExt; dz++) {
    for (let dx = -maxExt; dx <= maxExt; dx++) {
      const px = cx + dx
      const pz = cz + dz
      if (px < 1 || pz < 1 || px >= ctx.sizeX - 1 || pz >= ctx.sizeZ - 1) continue
      const i = ctx.index(px, pz)
      if (!t.land[i] || t.tier[i] !== tier) continue
      let inside = false
      for (const l of lobes) {
        const lx = dx - l.ox
        const lz = dz - l.oz
        const d = Math.hypot(lx, lz)
        const ang = Math.atan2(lz, lx)
        const w = 1 + 0.1 * Math.sin(ang * 3 + wobblePhase)
        if (d <= l.r * w) {
          inside = true
          break
        }
      }
      if (!inside) continue
      if (t.river[i]! > 0 && ctx.waterMap[i]! > bed + 1) continue
      if (ctx.heightMap[i]! < bed) continue
      ctx.heightMap[i] = bed
      ctx.waterMap[i] = Math.max(ctx.waterMap[i]!, bed + 1)
      if (!t.river[i]) t.river[i] = WATER_POND
    }
  }
}

export function ponds(ctx: WorldGenContext, cfg: Config): void {
  const t = td(ctx)
  const rng = ctx.rng('ponds')
  const pondCenters: Array<{ x: number; z: number }> = []
  let made = 0
  for (let tries = 0; tries < 600 && made < cfg.ponds.count; tries++) {
    const x = 5 + Math.floor(rng() * (ctx.sizeX - 10))
    const z = 5 + Math.floor(rng() * (ctx.sizeZ - 10))
    const i = ctx.index(x, z)
    const tier = t.tier[i]!
    if (tier < 0 || t.river[i]) continue
    // Ensure at least the first pond sits on the lowland meadow.
    if (made === 0 && tries < 300 && tier !== 0) continue
    if (pondCenters.some((p) => Math.hypot(p.x - x, p.z - z) < 14)) continue
    // Needs flat ground around the full organic multi-lobe footprint.
    const r = cfg.ponds.radius * (0.85 + rng() * 0.4)
    const R = Math.ceil(r * 1.35) + 1
    let flat = true
    for (let dz = -R; dz <= R && flat; dz++) {
      for (let dx = -R; dx <= R; dx++) {
        const j = ctx.index(Math.min(ctx.sizeX - 1, Math.max(0, x + dx)), Math.min(ctx.sizeZ - 1, Math.max(0, z + dz)))
        if (t.tier[j] !== tier || t.river[j]) {
          flat = false
          break
        }
      }
    }
    if (!flat) continue
    carveOrganicPond(ctx, x, z, r, groundOfTier(ctx.ground, tier, ctx.tier), tier, rng)
    pondCenters.push({ x, z })
    made++
  }
}

/** Share of ocean cells inside a ±r square around (x, z) — high on exposed capes, low in sheltered coves. */
function coastalExposure(land: Uint8Array, sizeX: number, sizeZ: number, x: number, z: number, r = 4): number {
  let sea = 0
  let total = 0
  for (let dz = -r; dz <= r; dz++) {
    const nz = z + dz
    for (let dx = -r; dx <= r; dx++) {
      const nx = x + dx
      total++
      if (nx < 0 || nz < 0 || nx >= sizeX || nz >= sizeZ || !land[nx + nz * sizeX]) sea++
    }
  }
  return sea / Math.max(1, total)
}

export function surface(ctx: WorldGenContext, cfg: Config): void {
  const t = td(ctx)
  const { sizeX, sizeZ } = ctx
  const b = cfg.blocks
  const dist = computeOceanDistance(t, sizeX, sizeZ)

  const sandNoise = ctx.noise('beach')
  const coastBiome = ctx.noise('coast-biome')
  const dirtNoise = ctx.noise('inland-dirt')
  const stoneNoise = ctx.noise('inland-stone')
  const coastVar = cfg.coast.variety
  const rockyAmt = cfg.coast.rockyHeadlands
  const inlandAmt = cfg.coast.inlandPatches

  const nearRiver = (x: number, z: number): boolean => {
    for (const [dx, dz] of NEIGHBOURS) {
      const nx = x + dx
      const nz = z + dz
      if (nx < 0 || nz < 0 || nx >= sizeX || nz >= sizeZ) continue
      if (t.river[nx + nz * sizeX] === WATER_RIVER) return true
    }
    return false
  }
  const nearCliffFoot = (x: number, z: number): boolean => {
    const ti = t.tier[x + z * sizeX]!
    if (ti !== 0) return false
    for (const [dx, dz] of NEIGHBOURS) {
      const nx = x + dx
      const nz = z + dz
      if (nx < 0 || nz < 0 || nx >= sizeX || nz >= sizeZ) continue
      if (t.tier[nx + nz * sizeX]! > 0) return true
    }
    return false
  }

  for (let i = 0; i < dist.length; i++) {
    const x = i % sizeX
    const z = (i / sizeX) | 0
    if (!t.land[i]) {
      ctx.surface[i] = b.sand
      continue
    }
    if (t.river[i]) {
      ctx.surface[i] = b.sand
      continue
    }
    const d = dist[i]!
    const ti = t.tier[i]!

    // Coastal rim on bluffs and exposed headlands (kept narrow so lighthouse capes keep grass inland).
    if (d <= 6 && rockyAmt > 0) {
      const exp = coastalExposure(t.land, sizeX, sizeZ, x, z, 4)
      const rockNoise = coastBiome(x * 0.055 + 14.2, z * 0.055 - 8.7)
      if (ti === 1 && d <= 2 && rockNoise > -0.35 * rockyAmt) {
        ctx.surface[i] = d === 1 ? b.cliff : b.stone
        continue
      }
      if (ti === 0 && d <= 2 && exp > 0.57 - rockyAmt * 0.14 && rockNoise > 0.08) {
        ctx.surface[i] = d === 1 ? b.stone : b.dirt
        continue
      }
    }

    // Varied sandy coves vs grassy meadow shores.
    if (ti === 0 && d <= cfg.beachWidth + 3) {
      const exp = d <= 6 ? coastalExposure(t.land, sizeX, sizeZ, x, z, 4) : 0.4
      const biome = coastBiome(x * 0.045, z * 0.045)
      const coveBonus = exp < 0.39 ? 2 : exp > 0.53 ? -1 : 0
      const grassStretch = coastVar > 0 && biome < -0.14 + (1 - coastVar) * -0.8 ? -cfg.beachWidth : 0
      const localWidth = Math.max(0, cfg.beachWidth + Math.round(sandNoise(x * 0.14, z * 0.14) * 1.6) + Math.round((coveBonus + grassStretch) * coastVar))
      if (d <= localWidth) {
        ctx.surface[i] = b.sand
        continue
      }
      // Subtle estuary sand/pebble banks along lower river reaches.
      if (d <= 6 && nearRiver(x, z)) {
        ctx.surface[i] = sandNoise(x * 0.25, z * 0.25) > 0.1 ? b.sand : b.dirt
        continue
      }
    }

    // Sparse inland surface accents (kept small so >85% of lowland stays lush core:grass).
    if (inlandAmt > 0 && d > 4 && !nearRiver(x, z)) {
      if (ti === 1) {
        const st = stoneNoise(x * 0.11 + 3.1, z * 0.11 - 7.4)
        if (st > 0.68 - inlandAmt * 0.18) {
          ctx.surface[i] = b.stone
          continue
        }
      } else {
        const dn = dirtNoise(x * 0.09 - 5.2, z * 0.09 + 11.8)
        const threshold = nearCliffFoot(x, z) ? 0.58 - inlandAmt * 0.16 : 0.78 - inlandAmt * 0.12
        if (dn > threshold) {
          ctx.surface[i] = b.dirt
          continue
        }
      }
    }

    ctx.surface[i] = b.grass
  }
}

export function voxels(ctx: WorldGenContext, cfg: Config): void {
  const t = td(ctx)
  const b = cfg.blocks
  const planks = ctx.block(b.planks)
  const n = {
    grass: ctx.block(b.grass),
    dirt: ctx.block(b.dirt),
    sand: ctx.block(b.sand),
    cliff: ctx.block(b.cliff),
    stone: ctx.block(b.stone),
    water: ctx.block(b.water),
  }
  const w = ctx.world
  for (let z = 0; z < ctx.sizeZ; z++) {
    for (let x = 0; x < ctx.sizeX; x++) {
      const i = ctx.index(x, z)
      const h = Math.min(ctx.height, ctx.heightMap[i]!)
      if (h <= 0) continue
      const top = ctx.surface[i] ? ctx.block(ctx.surface[i]!) : n.grass
      const isSand = top === n.sand
      // Layers from the top: surface, (sand under beaches), layered cliff rock, stone base.
      // Cliff faces therefore show the grass lip over warm rock strata.
      w.fillColumn(x, z, 0, Math.min(h, 2), n.stone)
      if (h > 2) w.fillColumn(x, z, 2, h, n.cliff)
      if (isSand) w.fillColumn(x, z, Math.max(0, h - 3), h - 1, n.sand)
      w.fillColumn(x, z, h - 1, h, top)
      const water = Math.min(ctx.height, ctx.waterMap[i]!)
      if (water > h) w.fillColumn(x, z, h, water, n.water)
      const deck = t.bridge?.[i] ?? 0
      if (deck > 0) w.fillColumn(x, z, deck - 1, deck, planks)
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Walkability

/** Height a walker stands at in a column, or -1 if it can't stand there (water, sea). */
export function standHeight(ctx: WorldGenContext, i: number): number {
  const t = td(ctx)
  const deck = t.bridge?.[i] ?? 0
  if (deck > 0) return deck
  if (!t.land[i] || ctx.waterMap[i]! > ctx.heightMap[i]!) return -1
  return ctx.heightMap[i]!
}

/** 4-connected regions where neighbours differ by at most `step` in height. */
export function walkRegions(sizeX: number, sizeZ: number, height: (i: number) => number, step: number) {
  const label = new Int32Array(sizeX * sizeZ).fill(-1)
  const sizes: number[] = []
  for (let start = 0; start < label.length; start++) {
    if (label[start] !== -1 || height(start) < 0) continue
    const id = sizes.length
    let count = 0
    const queue = [start]
    label[start] = id
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head]!
      count++
      const x = i % sizeX
      const z = (i / sizeX) | 0
      const h = height(i)
      for (const [dx, dz] of NEIGHBOURS) {
        const nx = x + dx
        const nz = z + dz
        if (nx < 0 || nz < 0 || nx >= sizeX || nz >= sizeZ) continue
        const j = nx + nz * sizeX
        if (label[j] !== -1) continue
        const hj = height(j)
        if (hj < 0 || Math.abs(hj - h) > step) continue
        label[j] = id
        queue.push(j)
      }
    }
    sizes.push(count)
  }
  return { label, sizes }
}

/**
 * Make the island walkable: repeatedly join the biggest region to another one with
 * stairs (down a cliff, built on the lower side) or a bridge (straight over a river or pond).
 */
export function connect(ctx: WorldGenContext, cfg: Config): void {
  const t = td(ctx)
  const { sizeX, sizeZ } = ctx
  const n = sizeX * sizeZ
  const step = cfg.paths.step
  t.bridge = new Int16Array(n)
  t.stairs = new Uint8Array(n)
  t.stairsBuilt = 0
  t.bridgesBuilt = 0
  const rng = ctx.rng('connect')
  const h = (i: number) => standHeight(ctx, i)
  // raised land higher than a step is for ladders
  const stairs = ctx.tier <= step
  const inside = (x: number, z: number) => x >= 1 && z >= 1 && x < sizeX - 1 && z < sizeZ - 1

  let regions = walkRegions(sizeX, sizeZ, h, step)
  for (let iter = 0; iter < cfg.paths.maxConnectors; iter++) {
    const { label, sizes } = regions
    const main = sizes.indexOf(Math.max(...sizes))
    const big = (id: number) => id >= 0 && id !== main && sizes[id]! >= cfg.paths.minRegion
    if (main < 0 || !sizes.some((_, id) => big(id))) break

    // Cells of the main region in random order.
    const cells: number[] = []
    for (let i = 0; i < n; i++) if (label[i] === main) cells.push(i)
    for (let i = cells.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      ;[cells[i], cells[j]] = [cells[j]!, cells[i]!]
    }

    let done = false
    for (const a of cells) {
      const ax = a % sizeX
      const az = (a / sizeX) | 0
      for (const [dx, dz] of NEIGHBOURS) {
        if (tryBridge(ax, az, dx, dz) || (stairs && tryStairs(ax, az, dx, dz))) {
          done = true
          break
        }
      }
      if (done) break
    }
    if (!done) break
    regions = walkRegions(sizeX, sizeZ, h, step)

    function tryBridge(ax: number, az: number, dx: number, dz: number): boolean {
      const a = ctx.index(ax, az)
      const deck = h(a)
      for (let len = 1; len <= cfg.paths.maxBridge; len++) {
        const x = ax + dx * len
        const z = az + dz * len
        if (!inside(x, z)) return false
        const i = ctx.index(x, z)
        if (t.river[i]) {
          // the deck must sit above the water surface
          // the deck replaces the top water cell; it must not be under deeper water
          if (ctx.waterMap[i]! > deck || ctx.heightMap[i]! > deck - 1) return false
          continue
        }
        if (len === 1 || h(i) !== deck || !big(label[i]!)) return false
        // Build: two planks wide when the parallel line is also valid.
        const span = (ox: number, oz: number) => {
          const out: number[] = []
          for (let m = 1; m < len; m++) {
            const j = ctx.index(ax + dx * m + ox, az + dz * m + oz)
            if (!t.river[j] || ctx.waterMap[j]! > deck) return null
            out.push(j)
          }
          return out
        }
        const main0 = span(0, 0)!
        const side = span(dz, dx) ?? span(-dz, -dx) ?? []
        for (const j of [...main0, ...side]) t.bridge![j] = deck
        t.bridgesBuilt!++
        return true
      }
      return false
    }

    function tryStairs(ax: number, az: number, dx: number, dz: number): boolean {
      const a = ctx.index(ax, az)
      const bx = ax + dx
      const bz = az + dz
      if (!inside(bx, bz)) return false
      const b = ctx.index(bx, bz)
      const ha = h(a)
      const hb = h(b)
      if (hb < 0 || !big(label[b]!) || Math.abs(ha - hb) <= step) return false
      // Stairs go on the lower side, walking away from the cliff.
      const [lowX, lowZ, high, low, sx, sz] = ha > hb ? [bx, bz, ha, hb, dx, dz] : [ax, az, hb, ha, -dx, -dz]
      const k = Math.ceil((high - low) / step) - 1 // steps between the cliff top and the lower ground
      const line = (ox: number, oz: number) => {
        const out: number[] = []
        for (let m = 0; m <= k; m++) {
          const x = lowX + sx * m + ox
          const z = lowZ + sz * m + oz
          if (!inside(x, z)) return null
          const j = ctx.index(x, z)
          if (h(j) !== low || t.river[j] || t.stairs![j] || t.bridge![j]) return null
          out.push(j)
        }
        return out
      }
      const first = line(0, 0)
      if (!first) return false
      const second = line(sz, sx) ?? line(-sz, -sx)
      for (const cellsLine of [first, second]) {
        if (!cellsLine) continue
        for (let m = 0; m < k; m++) {
          const j = cellsLine[m]!
          ctx.heightMap[j] = high - step * (m + 1)
          t.stairs![j] = 1
        }
      }
      t.stairsBuilt!++
      return true
    }
  }
  const big = regions.sizes.filter((s) => s >= cfg.paths.minRegion)
  t.regions = big.length
}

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
