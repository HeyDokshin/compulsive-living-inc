/** Step 100: the island's outline and its two levels, from the seed. */
import { type WorldGenContext } from '@sdk'
import { type Config, clamp, smoothstep, smin, type TerrainData, ELEVATION_LAYOUTS, ISLAND_ARCHETYPES } from './genConfig'
import { computeOceanDistance, MAX_LAND_RADIUS, NEIGHBOURS, fillEnclosedWater, groundOfTier, keepLargestComponent, quantile } from './genGrid'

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
