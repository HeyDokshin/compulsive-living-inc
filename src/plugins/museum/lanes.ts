/**
 * Who swims where in a tank, so that no fish ever goes through another (pure, tested in tests/plugins/museum/lanes.test.ts).
 * The water is shared out into rooms as deep as the tank, none in another; in each there is one oval, and those on it follow
 * one another at one pace, a little ahead now and then a little behind. An oval goes over, round or past what is hard there. The tallest choose first; a room is as near to where
 * its fish want to be as there is place. If they do not fit, more of them share an oval; if not even so, all are smaller.
 */
import type { Box } from './forms'
import { angleAt, GAP, laneFor, mostDrift, shareThatFits, type FishSize, type Lane, type LaneWish, type Spot } from './swim'
import type { Snag } from './snags'

export interface Tenant {
  size: FishSize
  wish: LaneWish
  /** It hangs where it is. */
  still: boolean
}

export interface Settled {
  lane: Lane
  /** The share of its size it has here. */
  share: number
}

/** The whole depth of a tank, or the half of it at its low or its high end. */
type Part = 'all' | 'low' | 'high'

/** A room of the water: along the tank, up, and how much of its depth. */
interface Room {
  part: Part
  u0: number
  u1: number
  y0: number
  y1: number
}

/** On one oval at the most; the shares of the way a fish likes to roam that are tried, and how much smaller it gets when there is no other way. */
const MOST = 6
const ROAMS = [1, 0.8, 0.6, 0.45]
const SHARES = [1, 0.93, 0.86, 0.79, 0.72, 0.65, 0.57, 0.5, 0.42, 0.35]
/** How bad it is beside one companion more to lose all the length of an oval, or all of one's size. */
const SHORT = 5
const SMALL = 14
/** What is tried, the best first. */
const WAYS = SHARES.flatMap((share) => ROAMS.flatMap((roam) => Array.from({ length: MOST }, (_, i) => ({ share, roam, most: i + 1 })))).sort(
  (a, b) => badness(a) - badness(b),
)
function badness(w: { share: number; roam: number; most: number }): number {
  return w.most + (1 - w.roam) * SHORT + (1 - w.share) * SMALL
}
/** Between two of them (blocks); how far a tail swings out (of its length), and how much higher than itself one needs its room; what a room gives up of its gap to the next. */
const BETWEEN = 0.06
const SWING = 0.05
const STIR = 0.02
const THIN = 0.035
/** The step a place is looked for with (blocks), and at how many points of the oval it is checked that two keep apart. */
const STEP = 0.25
const CHECKS = 32
/** So near they come to a rock (blocks); how bad it is to go through one beside being a block away from one's place; no fish gets smaller than this to go round them all. */
const BRUSH = 0.03
const MET = 6
const DRAWN_IN = 0.79
/** How much a wrong height counts beside a wrong place along the tank. */
const HEIGHT = 1.5

/** Do these take water from one another? */
const shares = (a: Part, b: Part) => a === 'all' || b === 'all' || a === b
const clamp = (v: number, most: number) => (v < -most ? -most : v > most ? most : v)

const spotAt = (lane: Lane, gone: number): Spot => {
  const t = angleAt(lane, gone)
  const [dx, dz] = [-lane.a * Math.sin(t), lane.b * Math.cos(t)]
  const l = Math.hypot(dx, dz) || 1
  return { x: lane.x + lane.a * Math.cos(t), z: lane.z + lane.b * Math.sin(t), c: dx / l, s: dz / l }
}

/** How far apart two fish are as seen from above, each a line from nose to tail (`la`, `lb`: half of it). */
export function apart(a: Spot, b: Spot, la: number, lb: number): number {
  const [dx, dz] = [b.x - a.x, b.z - a.z]
  const along = a.c * b.c + a.s * b.s
  const da = dx * a.c + dz * a.s
  const db = dx * b.c + dz * b.s
  const cross = 1 - along * along
  let s = cross > 1e-4 ? clamp((da - along * db) / cross, la) : 0
  const t = clamp(along * s - db, lb)
  s = clamp(along * t + da, la)
  return Math.hypot(dx + b.c * t - a.c * s, dz + b.s * t - a.s * s)
}

/** Where each starts on an oval, and how far it may drift from there. */
interface Line {
  starts: number[]
  drift: number
}

/** Put them one behind another on this oval; false if two of them would touch somewhere on it. */
function follow(lane: Lane, sizes: readonly FishSize[], still: boolean): Line | null {
  if (sizes.length === 1) return { starts: [0], drift: 0 }
  const spare = (lane.round - sizes.reduce((sum, s) => sum + s.long, 0)) / sizes.length
  if (spare < BETWEEN) return null
  const starts = [0]
  for (let i = 1; i < sizes.length; i++) starts.push(starts[i - 1]! + (sizes[i - 1]!.long + sizes[i]!.long) / 2 + spare)
  const clear = (drift: number) => {
    for (let i = 1; i < sizes.length; i++)
      for (let k = 0; k < i; k++) {
        const [a, b] = [sizes[i]!, sizes[k]!]
        const need = (a.wide + b.wide) / 2 + BETWEEN
        for (const off of drift ? [-2 * drift, 0, 2 * drift] : [0])
          for (let n = 0; n < CHECKS; n++) {
            const at = (lane.round * n) / CHECKS
            if (apart(spotAt(lane, at + starts[i]! + off), spotAt(lane, at + starts[k]!), a.long / 2, b.long / 2) < need) return false
          }
      }
    return true
  }
  const most = still ? 0 : Math.min((spare - BETWEEN) / 3, mostDrift(lane.pace))
  for (const drift of [most, most / 2, 0]) if (clear(drift)) return { starts, drift }
  return null
}

/** Give each fish of one tank its lane; `snags`: what is hard in it. */
export function settle(fish: readonly Tenant[], box: Box, snags?: readonly Snag[]): Settled[] {
  const work = settling(fish, box, snags)
  for (;;) {
    const step = work.next()
    if (step.done) return step.value
  }
}

/** The same a step at a time: in a full tank it takes longer than a frame may. */
export function* settling(fish: readonly Tenant[], box: Box, snags: readonly Snag[] = []): Generator<undefined, Settled[]> {
  const alongX = box.x1 - box.x0 >= box.z1 - box.z0
  const [from, to] = alongX ? [box.x0, box.x1] : [box.z0, box.z1]
  const own = (w: LaneWish) => (alongX ? w.x : w.z)
  const high = box.y1 - box.y0
  const roomy = (r: Omit<Room, 'part'>): Box => {
    const ys = { y0: Math.max(box.y0, r.y0 - THIN), y1: Math.min(box.y1, r.y1 + THIN) }
    return alongX ? { ...box, ...ys, x0: r.u0, x1: r.u1 } : { ...box, ...ys, z0: r.u0, z1: r.u1 }
  }
  const kept = fish.map((f) => shareThatFits(f.size, box))
  const scaled = (share: number) =>
    fish.map((f, i) => ({ long: f.size.long * share * kept[i]!, high: f.size.high * share * kept[i]!, wide: f.size.wide * share * kept[i]! }))

  /** The whole depth of the tank, or one side of it: past what stands on the other. */
  const halved = (water: Box, part: Part): Box => {
    if (part === 'all') return water
    const [lo, hi] = alongX ? (['z0', 'z1'] as const) : (['x0', 'x1'] as const)
    const middle = (water[lo] + water[hi]) / 2
    return { ...water, [part === 'low' ? hi : lo]: middle }
  }
  /** Ovals found already, by the room's length and the size of the biggest on it: many ways are tried. */
  const found = new Map<string, Lane>()
  /** The oval of these in a room so long at the near end of the tank, and where each is on it. */
  const oval = (group: readonly number[], sizes: readonly FishSize[], long: number, part: Part = 'all') => {
    const all = { long: 0, high: 0, wide: 0 }
    for (const i of group) {
      const s = sizes[i]!
      all.long = Math.max(all.long, s.long)
      all.high = Math.max(all.high, s.high)
      all.wide = Math.max(all.wide, s.wide + 2 * SWING * s.long)
    }
    const water = halved(roomy({ u0: from, u1: from + long, y0: box.y0, y1: box.y1 }), part)
    if (shareThatFits(all, water) < 1 - 1e-6) return null
    const lead = fish[group[0]!]!
    const key = `${part}|${long}|${all.long}|${all.wide}`
    const known = found.get(key)
    const lane = known
      ? { ...known, pace: Math.abs(lead.wish.pace), glide: lead.wish.phase * 3 }
      : laneFor({ ...lead.wish, x: (water.x0 + water.x1) / 2, z: (water.z0 + water.z1) / 2, roam: long }, all, water)
    if (!known) found.set(key, lane)
    const line = follow(
      lane,
      group.map((i) => sizes[i]!),
      lead.still,
    )
    if (!line) return null
    // where they come by, each as its middle and its half (shapes hang where they are)
    const path = lead.still ? line.starts.map((s) => spotAt(lane, lead.wish.phase * lane.round + s)) : null
    return { part, lane, line, path, half: all.long / 2, near: all.wide / 2 + BRUSH, met: path ? new Map<number, readonly Snag[]>() : metOn(key) }
  }
  /** What is in the way of those on an oval, by how far from the end of the tank their room begins; kept, for many ways are tried. */
  const ways = new Map<string, Map<number, readonly Snag[]>>()
  const metOn = (key: string) => {
    let met = ways.get(key)
    if (!met) ways.set(key, (met = new Map()))
    return met
  }
  /** What is in their way, whatever the height, if their room begins `away` from the end of the tank. */
  const inWay = (road: NonNullable<ReturnType<typeof oval>>, away: number): readonly Snag[] => {
    const key = Math.round(away * 1000)
    let met = road.met.get(key)
    if (met) return met
    const { lane, half, near } = road
    const path = road.path ?? Array.from({ length: CHECKS }, (_, n) => spotAt(lane, (lane.round * n) / CHECKS))
    const [ox, oz] = alongX ? [away, 0] : [0, away]
    met = snags.filter((g) => {
      const here = { x: g.x - ox, z: g.z - oz, c: g.c, s: g.s }
      const far = half + near + g.half + g.r
      if (Math.abs(here.x - lane.x) > lane.a + far || Math.abs(here.z - lane.z) > lane.b + far) return false
      return path.some((p) => (p.x - here.x) ** 2 + (p.z - here.z) ** 2 < far * far && apart(p, here, half, g.half) < near + g.r)
    })
    road.met.set(key, met)
    return met
  }
  /** Those of the bed choose their place there first. */
  const onBed = (i: number) => fish[i]!.wish.level === 0
  /** Heights right over what is hard. */
  const tops = [...new Set(snags.map((g) => Math.ceil(g.y1 * 10) / 10))]

  const attempt = (sizes: readonly FishSize[], most: number, roam: number, strict: boolean): Settled[] | null => {
    const left = fish.map((_, i) => i).sort((a, b) => Number(onBed(b)) - Number(onBed(a)) || sizes[b]!.high - sizes[a]!.high || a - b)
    const rooms: Array<{ group: number[]; room: Room; lane: Lane; line: Line; snags: readonly Snag[] }> = []
    while (left.length) {
      const first = left.shift()!
      const want = own(fish[first]!.wish)
      const longest = (g: readonly number[]) => Math.max(...g.map((i) => sizes[i]!.long))
      const wideOf = (g: readonly number[]) => Math.min(to - from, longest(g) + 2 * GAP + 2 * roam * fish[first]!.wish.roam)
      const trial = (g: readonly number[]) => oval(g, sizes, wideOf(g))
      const group = [first]
      let road = trial(group)
      if (!road) return null
      // those nearly as tall, whose place is near
      const near = left
        .filter((i) => fish[i]!.still === fish[first]!.still && onBed(i) === onBed(first))
        .sort((a, b) => {
          const far = (i: number) => (sizes[first]!.high - sizes[i]!.high) / high + (0.5 * Math.abs(own(fish[i]!.wish) - want)) / (to - from)
          return far(a) - far(b) || a - b
        })
      for (const i of near) {
        if (group.length >= most) break
        const more = trial([...group, i])
        if (!more) continue
        road = more
        group.push(i)
      }
      for (const i of group) if (i !== first) left.splice(left.indexOf(i), 1)
      const [long, tall] = [wideOf(group), Math.min(high, sizes[first]!.high + 2 * (GAP - THIN) + STIR)]
      const middle = group.reduce((sum, i) => sum + own(fish[i]!.wish), 0) / group.length
      // on the bed, under the surface, on or under those already there
      const ys = [box.y0, box.y1 - tall, ...rooms.flatMap(({ room }) => [room.y1, room.y0 - tall]), ...tops].filter(
        (y) => y >= box.y0 - 1e-6 && y + tall <= box.y1 + 1e-6,
      )
      const us = rooms.flatMap(({ room }) => [room.u1, room.u0 - long])
      for (let u = from; u < to - long; u += STEP) us.push(u)
      us.push(to - long)
      // (a small one may turn in half the depth, before a rock or behind it)
      const roads = [road]
      if (snags.length)
        for (const part of ['low', 'high'] as const) {
          const half = oval(group, sizes, long, part)
          if (half) roads.push(half)
        }
      let best: Room | null = null
      let cost = Infinity
      for (const y of ys)
        for (const u of us) {
          if (u < from - 1e-6 || u + long > to + 1e-6) continue
          const level = high - tall > 0.01 ? (y - box.y0) / (high - tall) : 0
          const c = Math.abs(u + long / 2 - middle) + HEIGHT * Math.abs(level - fish[first]!.wish.level)
          if (c >= cost) continue
          for (const way of roads) {
            const taken = rooms.some(
              ({ room: r }) => shares(r.part, way.part) && u < r.u1 - 1e-6 && u + long > r.u0 + 1e-6 && y < r.y1 - 1e-6 && y + tall > r.y0 + 1e-6,
            )
            if (taken) continue
            const met = snags.length ? inWay(way, u - from).filter((g) => g.y0 < y + tall - THIN && g.y1 > y + THIN).length : 0
            const all = c + met * MET
            if ((met && strict) || all >= cost) continue
            cost = all
            road = way
            best = { part: way.part, u0: u, u1: u + long, y0: y, y1: y + tall }
          }
        }
      if (!best) return null
      rooms.push({ group, room: best, lane: road.lane, line: road.line, snags: snags.length ? inWay(road, best.u0 - from) : [] })
    }
    const out: Settled[] = []
    rooms.forEach(({ group, room, lane, line, snags: under }, n) => {
      // what nobody has over and under them is theirs
      const beside = rooms.filter(({ room: r }) => r !== room && shares(r.part, room.part) && r.u0 < room.u1 - 1e-6 && r.u1 > room.u0 + 1e-6)
      const [low, top] = [room.y0, room.y1]
      room.y0 = Math.max(box.y0, ...beside.map(({ room: r }) => (r.y1 <= low + 1e-6 ? r.y1 : -Infinity)))
      room.y1 = Math.min(box.y1, ...beside.map(({ room: r }) => (r.y0 >= top - 1e-6 ? r.y0 : Infinity)))
      // (nor what is hard)
      for (const g of under)
        if (g.y1 <= low + THIN) room.y0 = Math.min(low, Math.max(room.y0, g.y1))
        else if (g.y0 >= top - THIN) room.y1 = Math.max(top, Math.min(room.y1, g.y0))
      const water = roomy(room)
      const away = room.u0 - from
      const [x, z] = alongX ? [lane.x + away, lane.z] : [lane.x, lane.z + away]
      const lead = fish[group[0]!]!
      const way = n % 2 ? 1 : -1
      const turn = lead.wish.phase * lane.round
      group.forEach((i, k) => {
        const { wish, still } = fish[i]!
        const mine = laneFor({ ...wish, roam: 0 }, sizes[i]!, water)
        const { low, top, bob, y } = mine
        const share = sizes[i]!.long / fish[i]!.size.long
        out[i] = {
          share,
          lane: { ...lane, x, z, low, top, bob, y, way, pace: still ? 0 : lane.pace, start: turn + line.starts[k]!, drift: line.drift, phase: wish.phase },
        }
      })
    })
    return out
  }

  for (const strict of snags.length ? [true, false] : [false])
    for (const { share, roam, most } of WAYS) {
      if (strict && share < DRAWN_IN) continue
      const done = attempt(scaled(share), most, roam, strict)
      if (done) return done
      yield
    }
  // (more fish than there is water for)
  const sizes = scaled(SHARES[SHARES.length - 1]!)
  return fish.map((f, i) => ({ share: sizes[i]!.long / f.size.long, lane: { ...laneFor(f.wish, sizes[i]!, box), ...(f.still ? { pace: 0 } : {}) } }))
}
