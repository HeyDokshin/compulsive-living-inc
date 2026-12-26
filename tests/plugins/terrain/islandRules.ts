/** What every island is to be, whatever its seed: looked over cell by cell, for tests over many seeds. */
import { WATER_POND, WATER_RIVER, ZONES } from '../../../src/plugins/terrain/gen'
import { pieces } from '../../../src/plugins/terrain/genGrid'
import { cfg, GROUND, island, type Island, SIZE } from './terrainIsland'

const N = SIZE * SIZE
const SIDES = [1, -1, SIZE, -SIZE]
/** What a plan may still lack: a small landmark that found no room, a kind of zone. */
const FORGIVEN = new Set(['small', 'kinds'])

/** What is wrong with an island (nothing: it is as it should be). */
export function faultsOf({ world, data: t }: Island): string[] {
  const out: string[] = []
  const say = (ok: boolean, what: string) => void (ok || out.push(what))
  const { plan } = t
  const [land, tier, river, bridge] = [t.land, t.tier, t.river, t.bridge!]
  for (const [fault, weight] of Object.entries(plan.faults)) say(FORGIVEN.has(fault), `plan: ${fault} ${weight}`)

  // the land: as much as asked for, off the edges of the world
  say(Math.abs(t.landFraction - cfg.island.size) < 0.05, `land ${t.landFraction}`)
  let edge = 0
  for (let k = 0; k < SIZE; k++) for (const i of [k, k + SIZE, k + (SIZE - 1) * SIZE, k * SIZE, k * SIZE + 1, k * SIZE + SIZE - 1]) edge += land[i]!
  say(edge === 0, `${edge} cells of land at the edge of the world`)

  // walls without teeth, no land a cell wide
  let teeth = 0
  let thin = 0
  const dry = (i: number) => land[i] === 1 && !river[i]
  for (let i = SIZE; i < N - SIZE; i++) {
    if (!land[i] || plan.stacks[i]) continue
    const same = SIDES.filter((d) => tier[i + d]! > 0 === tier[i]! > 0 && land[i + d]).length
    if (tier[i]! > 0 ? same < 2 : SIDES.filter((d) => tier[i + d]! > 0 && !plan.stacks[i + d]).length > 2) teeth++
    if (dry(i) && ((!dry(i + 1) && !dry(i - 1)) || (!dry(i + SIZE) && !dry(i - SIZE)))) thin++
  }
  say(teeth === 0, `${teeth} teeth in the walls`)
  say(thin <= 2, `${thin} cells of land one cell wide`)

  // walking: every part of the ground worth it, from the green
  say(t.regions === 1, `${t.regions} parts of the ground`)
  const low = pieces(
    land.map((v, i) => (v && tier[i] === 0 && (!river[i] || bridge[i]) ? 1 : 0)),
    SIZE,
    SIZE,
  )
  const home = low.label[plan.green.x + plan.green.z * SIZE]!
  let walked = 0
  let dryLow = 0
  let greenBad = 0
  for (let i = 0; i < N; i++) {
    if (low.label[i]! >= 0) dryLow++
    if (home >= 0 && low.label[i] === home) walked++
    if (ZONES[plan.zones[i]!] === 'green' && (tier[i] !== 0 || river[i] || world.getId(i % SIZE, GROUND - 1, Math.floor(i / SIZE)) !== 'core:grass')) greenBad++
  }
  say(walked / dryLow > 0.75, `${walked} cells of ${dryLow} walked to from the green without a bridge over the sea`)
  say(greenBad === 0, `${greenBad} cells of the green are not lawn`)

  // zones: big enough to be places, none beside another of its kind
  const zones = new Map<string, number>()
  ZONES.forEach((kind, z) => {
    if (!z) return
    const { sizes } = pieces(
      plan.zones.map((v) => (v === z ? 1 : 0)),
      SIZE,
      SIZE,
    )
    if (sizes.length) zones.set(kind, sizes.reduce((a, b) => a + b, 0))
  })
  say(zones.size >= 6, `only ${[...zones.keys()].join(', ')}`)
  const none = land.reduce((n, v, i) => n + (v && !plan.stacks[i] && !plan.zones[i] ? 1 : 0), 0)
  say(none < 40, `${none} cells of land in no zone`)

  // the coast: half of it sand, the rest grass and rock
  const coast = { sand: 0, other: 0 }
  for (let i = SIZE; i < N - SIZE; i++) {
    if (!land[i] || plan.stacks[i] || river[i] || SIDES.every((d) => land[i + d])) continue
    const top = world.getId(i % SIZE, (tier[i]! > 0 ? GROUND + 2 : GROUND) - 1, Math.floor(i / SIZE))
    coast[top === 'core:sand' ? 'sand' : 'other']++
  }
  const sand = coast.sand / (coast.sand + coast.other)
  say(sand > 0.38 && sand < 0.66, `sand on ${Math.round(sand * 100)}% of the coast`)

  // water: a river that gets to the sea, still water
  let mouths = 0
  let ponds = 0
  for (let i = SIZE; i < N - SIZE; i++) {
    if (river[i] === WATER_RIVER && SIDES.some((d) => !land[i + d])) mouths++
    if (river[i] === WATER_POND) ponds++
  }
  say(mouths > 0, 'no river gets to the sea')
  say(ponds >= 14, `${ponds} cells of ponds`)
  say(plan.waterfalls > 0, 'no waterfall')
  return out
}

/** What is wrong with the islands of these seeds, told by seed. */
export async function faultsOfSeeds(from: number, to: number): Promise<string[]> {
  const out: string[] = []
  for (let seed = from; seed <= to; seed++) for (const fault of faultsOf(await island(seed))) out.push(`seed ${seed}: ${fault}`)
  return out
}
