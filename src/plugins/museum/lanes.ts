/**
 * Who swims where in a tank, so that no fish ever goes through another (pure, tested in tests/plugins/museum/lanes.test.ts).
 * The water is shared out into rooms as deep as the tank, none in another; in each there is one oval, and those on it follow
 * one another at one pace, a little ahead now and then a little behind. The tallest choose first; a room is as near to where
 * its fish want to be as there is place. If they do not fit, more of them share an oval; if not even so, all are smaller.
 */
import type { Box } from './forms'
import { angleAt, GAP, laneFor, mostDrift, shareThatFits, type FishSize, type Lane, type LaneWish } from './swim'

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

/** A room of the water: along the tank, and up. */
interface Room {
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
/** How much a wrong height counts beside a wrong place along the tank. */
const HEIGHT = 1.5

const clamp = (v: number, most: number) => (v < -most ? -most : v > most ? most : v)

interface Spot {
  x: number
  z: number
  /** Which way it lies. */
  c: number
  s: number
}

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

/** Give each fish of one tank its lane. */
export function settle(fish: readonly Tenant[], box: Box): Settled[] {
  const alongX = box.x1 - box.x0 >= box.z1 - box.z0
  const [from, to] = alongX ? [box.x0, box.x1] : [box.z0, box.z1]
  const own = (w: LaneWish) => (alongX ? w.x : w.z)
  const high = box.y1 - box.y0
  const roomy = (r: Room): Box => {
    const ys = { y0: Math.max(box.y0, r.y0 - THIN), y1: Math.min(box.y1, r.y1 + THIN) }
    return alongX ? { ...box, ...ys, x0: r.u0, x1: r.u1 } : { ...box, ...ys, z0: r.u0, z1: r.u1 }
  }
  const kept = fish.map((f) => shareThatFits(f.size, box))
  const scaled = (share: number) =>
    fish.map((f, i) => ({ long: f.size.long * share * kept[i]!, high: f.size.high * share * kept[i]!, wide: f.size.wide * share * kept[i]! }))

  /** Ovals found already, by the room's length and the size of the biggest on it: many ways are tried. */
  const found = new Map<string, Lane>()
  /** The oval of these in a room so long at the near end of the tank, and where each is on it. */
  const oval = (group: readonly number[], sizes: readonly FishSize[], long: number) => {
    const all = { long: 0, high: 0, wide: 0 }
    for (const i of group) {
      const s = sizes[i]!
      all.long = Math.max(all.long, s.long)
      all.high = Math.max(all.high, s.high)
      all.wide = Math.max(all.wide, s.wide + 2 * SWING * s.long)
    }
    const water = roomy({ u0: from, u1: from + long, y0: box.y0, y1: box.y1 })
    if (shareThatFits(all, water) < 1 - 1e-6) return null
    const lead = fish[group[0]!]!
    const key = `${long}|${all.long}|${all.wide}`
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
    return line && { lane, line }
  }

  const attempt = (sizes: readonly FishSize[], most: number, roam: number): Settled[] | null => {
    const left = fish.map((_, i) => i).sort((a, b) => sizes[b]!.high - sizes[a]!.high || a - b)
    const rooms: Array<{ group: number[]; room: Room; lane: Lane; line: Line }> = []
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
        .filter((i) => fish[i]!.still === fish[first]!.still)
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
      const ys = [box.y0, box.y1 - tall, ...rooms.flatMap(({ room }) => [room.y1, room.y0 - tall])].filter(
        (y) => y >= box.y0 - 1e-6 && y + tall <= box.y1 + 1e-6,
      )
      const us = rooms.flatMap(({ room }) => [room.u1, room.u0 - long])
      for (let u = from; u < to - long; u += STEP) us.push(u)
      us.push(to - long)
      let best: Room | null = null
      let cost = Infinity
      for (const y of ys)
        for (const u of us) {
          if (u < from - 1e-6 || u + long > to + 1e-6) continue
          const level = high - tall > 0.01 ? (y - box.y0) / (high - tall) : 0
          const c = Math.abs(u + long / 2 - middle) + HEIGHT * Math.abs(level - fish[first]!.wish.level)
          if (c >= cost || rooms.some(({ room: r }) => u < r.u1 - 1e-6 && u + long > r.u0 + 1e-6 && y < r.y1 - 1e-6 && y + tall > r.y0 + 1e-6)) continue
          cost = c
          best = { u0: u, u1: u + long, y0: y, y1: y + tall }
        }
      if (!best) return null
      rooms.push({ group, room: best, ...road })
    }
    const out: Settled[] = []
    rooms.forEach(({ group, room, lane, line }, n) => {
      // what nobody has over and under them is theirs
      const beside = rooms.filter(({ room: r }) => r !== room && r.u0 < room.u1 - 1e-6 && r.u1 > room.u0 + 1e-6)
      const [low, top] = [room.y0, room.y1]
      room.y0 = Math.max(box.y0, ...beside.map(({ room: r }) => (r.y1 <= low + 1e-6 ? r.y1 : -Infinity)))
      room.y1 = Math.min(box.y1, ...beside.map(({ room: r }) => (r.y0 >= top - 1e-6 ? r.y0 : Infinity)))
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

  for (const { share, roam, most } of WAYS) {
    const done = attempt(scaled(share), most, roam)
    if (done) return done
  }
  // (more fish than there is water for)
  const sizes = scaled(SHARES[SHARES.length - 1]!)
  return fish.map((f, i) => ({ share: sizes[i]!.long / f.size.long, lane: { ...laneFor(f.wish, sizes[i]!, box), ...(f.still ? { pace: 0 } : {}) } }))
}
