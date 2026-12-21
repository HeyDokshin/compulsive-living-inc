/** Steps 300 and 400: what the ground is made of, and the blocks themselves. */
import { type WorldGenContext } from '@sdk'
import { type Config, td } from './genConfig'
import { computeOceanDistance, NEIGHBOURS } from './genGrid'
import { WATER_RIVER } from './genWater'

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
