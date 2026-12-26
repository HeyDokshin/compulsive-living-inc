/** Steps 300 and 400: what the ground is made of — beaches, rocky and grassy shores, each zone's own soil — and the blocks themselves. */
import type { WorldGenContext } from '@sdk'
import { type Config, smoothstep, td } from './genConfig'
import { Counts, distanceTo } from './genGrid'
import { zoneNumber } from './genZones'

/** The shore by what one steps on there. */
const GRASSY = 1
const SANDY = 2
const ROCKY = 3

/**
 * What every cell of the shore is (0: not the shore, or a cliff), and how deep its beach goes. Sand gathers where the
 * land shelters it, rock is bare where the sea comes from all sides; so much of each as the settings say.
 */
function shores(ctx: WorldGenContext, cfg: Config) {
  const { sizeX, sizeZ } = ctx
  const { land, tier, river, plan } = td(ctx)
  const k = Math.min(sizeX, sizeZ) / 160
  const wander = ctx.noise('shore')
  const firm = new Counts(land, sizeX, sizeZ)
  const fresh = new Counts(river, sizeX, sizeZ)
  const [dunes, wetland] = [zoneNumber('dunes'), zoneNumber('wetland')]
  const cells: number[] = []
  let cliffs = 0
  const score = new Float32Array(land.length)
  for (let z = 1; z < sizeZ - 1; z++)
    for (let x = 1; x < sizeX - 1; x++) {
      const i = x + z * sizeX
      if (!land[i] || plan.stacks[i] || river[i] || (land[i + 1] && land[i - 1] && land[i + sizeX] && land[i - sizeX])) continue
      if (tier[i]! > 0) {
        cliffs++
        continue
      }
      cells.push(i)
      const shelter = firm.in(x - 5, z - 5, x + 5, z + 5) / 121
      const zone = plan.zones[i]
      const landing = Math.hypot(x - plan.landing.x, z - plan.landing.z) < 17 * k ? 9 : 0
      score[i] =
        wander(x * 0.022, z * 0.022) * 0.5 +
        (shelter - 0.55) * 1.4 +
        landing +
        (zone === dunes ? 2 : zone === wetland ? -0.6 : 0) -
        (fresh.in(x - 5, z - 5, x + 5, z + 5) > 6 ? 0.25 : 0)
    }
  const all = cells.length + cliffs
  const order = [...cells].sort((a, b) => score[b]! - score[a]! || a - b)
  let line = Infinity
  let kind = new Uint8Array(land.length)
  // no beach or rock a step long: each goes with most of the shore about it — and then as much more or less sand to begin
  // with as it takes for the share to come out
  let want = cfg.coast.sand
  for (let turn = 0; turn < 5; turn++) {
    const sandy = Math.max(0, Math.min(order.length, Math.round(all * want)))
    const rocky = Math.max(0, Math.min(order.length - sandy, Math.round(all * cfg.coast.rock) - cliffs))
    line = sandy ? score[order[sandy - 1]!]! : Infinity
    order.forEach((i, n) => void (kind[i] = n < sandy ? SANDY : n >= order.length - rocky ? ROCKY : GRASSY))
    for (let pass = 0; pass < 3; pass++) {
      const next = kind.slice()
      for (const i of cells) {
        const votes = [0, 0, 0, 0]
        for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) votes[kind[i + dx + dz * sizeX] ?? 0]!++
        const most = Math.max(votes[GRASSY]!, votes[SANDY]!, votes[ROCKY]!)
        if (votes[kind[i]!]! < most) next[i] = votes.indexOf(most, 1)
      }
      kind = next
    }
    // (dunes are sand whatever their shore is)
    const off = cfg.coast.sand - cells.reduce((n, i) => n + (kind[i] === SANDY || (kind[i] === GRASSY && plan.zones[i] === dunes) ? 1 : 0), 0) / all
    if (Math.abs(off) < 0.04) break
    want += off
  }
  const deep = (i: number) => {
    const { narrow, wide } = cfg.coast
    return narrow + (wide - narrow) * smoothstep(0, 0.45, score[i]! - line)
  }
  return { cells, kind, deep }
}

export function surface(ctx: WorldGenContext, cfg: Config): void {
  const { land, tier, river, plan, oceanDistance } = td(ctx)
  const { sizeX, sizeZ } = ctx
  const b = cfg.blocks
  const { cells, kind, deep } = shores(ctx, cfg)
  const patches = ctx.noise('patches')
  const crumbs = ctx.noise('patches-fine')
  const edge = distanceTo(
    tier.map((v) => (v > 0 ? 0 : 1)),
    sizeX,
    sizeZ,
  )
  const water = distanceTo(river, sizeX, sizeZ)
  const clearing = plan.landmarks.find((l) => l.kind === 'old_tree')
  const open = (x: number, z: number) => !clearing || Math.hypot(x - clearing.x, z - clearing.z) > clearing.r
  const [green, dunes, wetland, heights, wood] = (['green', 'dunes', 'wetland', 'heights', 'wood'] as const).map(zoneNumber)

  for (let i = 0; i < land.length; i++) {
    const x = i % sizeX
    const z = Math.floor(i / sizeX)
    if (!land[i]) {
      ctx.surface[i] = b.sand
      continue
    }
    const up = tier[i]! > 0
    if (river[i] || plan.stacks[i]) {
      // (a stream on a hill has a bed of the hill's own rock: it shows in the cliff under its fall)
      // (…and the top of a rock in the sea is grown over, its brink bare)
      const grown = plan.stacks[i] && ![i + 1, i - 1, i + sizeX, i - sizeX].some((j) => plan.stacks[j]! < plan.stacks[i]!)
      ctx.surface[i] = grown ? b.grass : up || plan.stacks[i] ? b.cliff : b.sand
      continue
    }
    const zone = plan.zones[i]
    const p = patches(x * 0.075, z * 0.075) + crumbs(x * 0.21, z * 0.21) * 0.25
    let top = b.grass
    if (up) {
      // bare rock: grey well inside a hill, the cliff's own where it could show in the wall
      if (zone === heights ? p > 0.42 : p > 0.86) top = edge[i]! > 3 ? b.stone : b.cliff
      else if (water[i]! < 2.3 && p > 0.25) top = b.cliff
    } else if (zone === dunes) {
      // (a hollow well behind the dunes is green, and something grows in it)
      top = p < 0.45 - cfg.coast.hollows * smoothstep(6, 12, oceanDistance[i]!) ? b.sand : b.grass
    } else if (zone === wetland) top = water[i]! < 2.4 && p > 0.12 ? b.dirt : b.grass
    else if (zone === wood) top = p > 0.66 ? b.dirt : b.grass
    ctx.surface[i] = top
  }
  for (const want of [ROCKY, SANDY])
    for (const i of cells) {
      if (kind[i] !== want) continue
      const x = i % sizeX
      const z = Math.floor(i / sizeX)
      const r = want === SANDY ? deep(i) : 1.4 + (patches(x * 0.12, z * 0.12) + 1) * 0.5
      for (let cz = Math.ceil(z - r); cz <= z + r; cz++)
        for (let cx = Math.ceil(x - r); cx <= x + r; cx++) {
          const j = cx + cz * sizeX
          if (Math.hypot(cx - x, cz - z) > r || !land[j] || tier[j] !== 0 || river[j] || plan.zones[j] === green || !open(cx, cz)) continue
          ctx.surface[j] = want === SANDY ? b.sand : b.stone
        }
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
