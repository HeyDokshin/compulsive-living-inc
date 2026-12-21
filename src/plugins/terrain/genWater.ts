/** Steps 200 and 210: rivers running down to the sea (with falls from the upper level) and ponds. */
import { type WorldGenContext } from '@sdk'
import { type Config, td, clamp, smoothstep, type TerrainData } from './genConfig'
import { computeOceanDistance, NEIGHBOURS, groundOfTier } from './genGrid'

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
export function carveCell(ctx: WorldGenContext, px: number, pz: number, ground: number, kind = WATER_RIVER): void {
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
export function nearHighlandRiver(ctx: WorldGenContext, t: TerrainData, px: number, pz: number, rad = 2): boolean {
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
export function lower(ctx: WorldGenContext, x: number, z: number, r: number): void {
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
export function computeLowlandDistance(t: TerrainData, sizeX: number, sizeZ: number): Int16Array {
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
export function gradientHeading(dist: Int16Array, sizeX: number, sizeZ: number, xi: number, zi: number, fallback: number): number {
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
export function isSolidTierPatch(t: TerrainData, sizeX: number, sizeZ: number, cx: number, cz: number, rad: number, wantTier: number): boolean {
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
export function carveOrganicPond(ctx: WorldGenContext, cx: number, cz: number, baseR: number, ground: number, tier: number, rng: () => number): void {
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
