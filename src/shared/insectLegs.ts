/**
 * How insects walk (pure, tested in tests/shared/insect-legs.test.ts). A foot that is down stays where it was put; the
 * body goes on over it, and before the leg runs out of reach the foot is lifted and set down ahead. When each leg
 * steps depends on how many there are: three by turns for six legs (a tripod always stands), four by turns for a
 * spider, a wave down the row for the many. The pace of it is the way walked, never the clock.
 *
 * Places are on a surface: the ground (x, z) or a trunk rolled out flat (`Footing.curve`). `+f` is where the insect
 * looks, `+s` its right side.
 */
import type { InsectDef } from '../engine/models/insect'

/** What it walks on: how high it is there (blocks), and how it is rounded across the first axis (1 / radius; 0: flat). */
export interface Footing {
  height(a: number, b: number): number
  curve: number
  /** A small thing ends here (a flower's rim, round its middle): no foot is put further out. */
  edge?: { a: number; b: number; r: number }
}

const spot = { a: 0, b: 0 }
/** The nearest place to this one there is something to stand on (read it at once: the next call writes it over). */
function onto({ edge }: Footing, a: number, b: number): { readonly a: number; readonly b: number } {
  const k = edge ? Math.min(1, edge.r / Math.max(1e-6, Math.hypot(a - edge.a, b - edge.b))) : 1
  spot.a = k < 1 ? edge!.a + (a - edge!.a) * k : a
  spot.b = k < 1 ? edge!.b + (b - edge!.b) * k : b
  return spot
}

/** What is so much higher or lower than under its body is another step of the land (blocks): no foot goes there. */
const LEDGE = 0.4
/** How high it is at a place, for an insect that is at height `here`: over a ledge as if the ground went on. */
export function footing(on: Footing, a: number, b: number, here: number): number {
  const h = on.height(a, b)
  return Math.abs(h - here) > LEDGE ? here : h
}

/** How a leg is built, in the insect's own units. */
export interface LegPlan {
  /** Its number in the model, 1 the right one, -1 the left. */
  readonly i: number
  readonly side: 1 | -1
  readonly use: 'walk' | 'soft' | 'spring' | 'oar' | 'hold'
  readonly hip: readonly [number, number, number]
  readonly knee: readonly [number, number, number]
  readonly ankle: readonly [number, number, number]
  readonly toe: readonly [number, number, number]
  /** A stub: it only swings about its hip. */
  readonly stub: boolean
  readonly thigh: number
  readonly shin: number
  /** How far along its foot is when it walks, midway from as far ahead as it reaches to as far behind (it stands at `toe`). */
  readonly mid: number
  /** When in the cycle it is lifted (0…1). */
  readonly turn: number
}

export interface InsectPlan {
  readonly legs: readonly LegPlan[]
  /** How far a foot may be from where it rests, ahead and behind, and still be reached (units). */
  readonly reach: number
  /** Its middle joint's height: a step is lifted by a share of it (units). */
  readonly knee: number
  /** How far out the feet are: what turning on the spot is measured by (units). */
  readonly wide: number
  /** Its lowest between the legs: how much it can come down to a round thing it sits on (units). */
  readonly belly: number
}

/** Legs in a row of more than this step in a wave. */
const MANY = 8
/** How far on in the cycle the next leg of a row is, or the next ring of a caterpillar with the feet under it. */
export const WAVE = 0.14
/** How straight a leg gets at most (share of its length). */
const STRAIGHT = 0.985

/** Which of a row of rings is over this place along the body. */
export function ringAt(rings: ReadonlyArray<{ readonly at: readonly [number, number, number] }>, x: number): number {
  let best = 0
  for (let i = 1; i < rings.length; i++) if (Math.abs(rings[i]!.at[0] - x) < Math.abs(rings[best]!.at[0] - x)) best = i
  return best
}

/** Of how far a leg goes to either side of its hip, how much its foot may stand ahead or behind as it walks. */
const ASIDE = 0.35
/** A stub swings this share of its length to either side. */
const STUB = 0.8

export function insectPlan(def: InsectDef): InsectPlan {
  const pairs = def.legs.length
  const rings = def.bones.filter((b) => b.name.startsWith('ring'))
  const legs: LegPlan[] = []
  let reach = Infinity
  let knee = 0
  let wide = 0
  def.legs.forEach((l, i) => {
    const stub = l.points.length === 2
    const pt = (k: number) => l.points[Math.min(k, l.points.length - 1)]!
    const [hip, bent, ankle, toe] = [pt(0), pt(1), pt(2), pt(3)]
    const thigh = Math.hypot(bent[0] - hip[0], bent[1] - hip[1], bent[2] - hip[2])
    const shin = Math.hypot(ankle[0] - bent[0], ankle[1] - bent[1], ankle[2] - bent[2])
    const long = (thigh + shin) * STRAIGHT
    const across = Math.hypot(ankle[1] - hip[1], ankle[2] - hip[2])
    const sweep = stub ? STUB * thigh : Math.sqrt(Math.max(0, long * long - across * across))
    const lead = Math.min(sweep * ASIDE, Math.max(-sweep * ASIDE, ankle[0] - hip[0]))
    if (l.use !== 'hold') {
      reach = Math.min(reach, Math.max(0.2, sweep - Math.abs(lead)))
      wide = Math.max(wide, Math.hypot(toe[0], toe[2]))
      if (l.use === 'walk') knee = Math.max(knee, bent[1])
    }
    for (const side of [1, -1] as const) {
      const on = (p: readonly [number, number, number]) => [p[0], p[1], p[2] * side] as const
      // (a caterpillar's feet go up with the ring they are under, both at once)
      const turn = l.use === 'soft' ? ringAt(rings, hip[0]) * WAVE : pairs * 2 > MANY ? i * WAVE + (side < 0 ? 0.5 : 0) : ((i + (side > 0 ? 0 : 1)) % 2) * 0.5
      legs.push({
        i,
        side,
        use: l.use,
        hip: on(hip),
        knee: on(bent),
        ankle: on(ankle),
        toe: on(toe),
        stub,
        thigh,
        shin,
        mid: hip[0] + lead + toe[0] - ankle[0],
        turn: turn - Math.floor(turn),
      })
    }
  })
  const belly = def.hulls.reduce((low, h) => (h.part && h.part !== 'body' ? low : Math.min(low, (h.from[1] + h.to[1]) / 2 - (h.down ?? h.up))), Infinity)
  return { legs, reach: Number.isFinite(reach) ? reach : 1, knee, wide, belly: Number.isFinite(belly) ? Math.max(0, belly) : 0 }
}

/** How a body plan steps (part of its gait in the config). */
export interface Steps {
  /** How long a stride is: a share of the farthest its legs reach (0…1). */
  stride: number
  /** Share of a stride a foot is down (½ and more: a tripod always stands). */
  down: number
  /** How high a foot is lifted: a share of the knees' height. */
  high: number
  /** Strides a second it finishes its steps with when it stops. */
  settle: number
}

/** How much quicker the first steps are. */
const QUICK = 1

/** On a trunk the feet stand narrower, the more the rounder it is to the insect, and never further round it than this (rad). */
const NARROW = 0.3
const ROUND = 0.9
const narrow = (plan: InsectPlan, size: number, on: Footing) => {
  const round = on.curve * plan.wide * size
  return round > 0 ? Math.min(1 - NARROW * Math.min(1, round), ROUND / round) : 1
}

/** A foot this near its place (share of the reach) need not be put right when the insect stands. */
const NEAR = 0.12
/** No more than this of a stride at once (a step would be skipped), and in so many bits a frame at most. */
const AT_ONCE = 0.34
const BITS = 6
/** On the last of its way through the air a foot aims no more. */
const AIMED = 0.75

/** Where the feet of one insect are. `size` is blocks to a unit. */
export class InsectFeet {
  /** Where each foot stands or is (on the surface, and how high). */
  readonly a: Float32Array
  readonly b: Float32Array
  readonly h: Float32Array
  /** How far through its step each is (0…1); -1: it stands. */
  readonly step: Float32Array
  private readonly from: Float32Array
  private readonly to: Float32Array
  /** Strides made so far. */
  cycle = 0
  /** It stands with every foot in its place. */
  settled = true
  /** Legs that are stretched (or pressed) to where they can go no further: these feet step next, whoever's turn it is. */
  readonly strained: Uint8Array
  /** Strides since it set off. */
  private since = 0
  private was = { a: NaN, b: 0, heading: 0 }

  constructor(readonly plan: InsectPlan) {
    const n = plan.legs.length
    this.a = new Float32Array(n)
    this.b = new Float32Array(n)
    this.h = new Float32Array(n)
    this.step = new Float32Array(n).fill(-1)
    this.strained = new Uint8Array(n)
    this.from = new Float32Array(n * 3)
    this.to = new Float32Array(n * 3)
  }

  /** Every foot where it rests under a body at (a, b): just come, or come down from the air. */
  stand(a: number, b: number, heading: number, size: number, on: Footing): void {
    const s = Math.sin(heading)
    const c = Math.cos(heading)
    const k = narrow(this.plan, size, on)
    const { legs } = this.plan
    const here = on.height(a, b)
    for (let i = 0; i < legs.length; i++) {
      const { toe } = legs[i]!
      const at = onto(on, a + (toe[0] * s - toe[2] * k * c) * size, b + (toe[0] * c + toe[2] * k * s) * size)
      this.a[i] = at.a
      this.b[i] = at.b
      this.strained[i] = 0
      this.h[i] = footing(on, this.a[i]!, this.b[i]!, here)
      this.step[i] = -1
    }
    this.was.a = a
    this.was.b = b
    this.was.heading = heading
    this.settled = true
  }

  /** The body has come to (a, b), turned to `heading`: the feet that are due step. */
  go(dt: number, a: number, b: number, heading: number, size: number, on: Footing, how: Steps): void {
    const { was } = this
    if (Number.isNaN(was.a)) this.stand(a, b, heading, size, on)
    // on the run, or where frames are few, it makes much of a stride in one of them: then bit by bit, or feet would be left behind
    const turned = Math.atan2(Math.sin(heading - was.heading), Math.cos(heading - was.heading))
    const way = Math.hypot(a - was.a, b - was.b) + Math.abs(turned) * this.plan.wide * size
    const bits = Math.min(BITS, Math.ceil((way * how.down) / (2 * this.plan.reach * how.stride * size * AT_ONCE)))
    for (let left = bits; left > 1; left--)
      this.pace(dt / bits, was.a + (a - was.a) / left, was.b + (b - was.b) / left, was.heading + turned / bits, size, on, how)
    this.pace(bits > 1 ? dt / bits : dt, a, b, heading, size, on, how)
  }

  private pace(dt: number, a: number, b: number, heading: number, size: number, on: Footing, how: Steps): void {
    const { was, plan } = this
    const da = a - was.a
    const db = b - was.b
    const turned = Math.atan2(Math.sin(heading - was.heading), Math.cos(heading - was.heading))
    was.a = a
    was.b = b
    was.heading = heading
    // in a stride the body goes as far as a foot that is down may lag, from ahead of its place to behind it
    const stride = (2 * plan.reach * how.stride * size) / how.down
    const way = Math.hypot(da, db) + Math.abs(turned) * plan.wide * size
    const still = way < 1e-6
    let on1 = way / stride
    if (still) {
      if (this.settled) return
      on1 = how.settle * dt
    } else {
      if (this.settled) {
        // off from standing: a set of legs lifts at once
        this.settled = false
        this.cycle = Math.ceil(this.cycle) - 1e-4
        this.since = 0
      }
      // (its feet are under it, not ahead: the first steps are quick and short)
      if (this.since < 1) on1 *= 1 + QUICK * (1 - this.since)
      this.since += on1
    }
    on1 = Math.min(on1, AT_ONCE)
    const before = this.cycle
    this.cycle += on1
    const air = 1 - how.down
    const s = Math.sin(heading)
    const c = Math.cos(heading)
    const close = narrow(plan, size, on) * size
    const here = on.height(a, b)
    let off = false
    for (let i = 0; i < plan.legs.length; i++) {
      const l = plan.legs[i]!
      if (l.use === 'hold') continue
      const f = (still ? l.toe[0] : l.mid) * size
      const r = l.toe[2] * close
      const rests = onto(on, a + f * s - r * c, b + f * c + r * s)
      const ha = rests.a
      const hb = rests.b
      let k = this.step[i]!
      if (k < 0) {
        const astray = Math.hypot(this.a[i]! - ha, this.b[i]! - hb)
        if (astray > NEAR * plan.reach * size) off = true
        else if (still) continue
        const due = before - l.turn
        const now = this.cycle - l.turn
        // its turn comes round — or it is about to be left behind
        const late = this.strained[i] === 1 && astray > NEAR * plan.reach * size
        if (Math.floor(now) === Math.floor(due) && !late) continue
        k = Math.floor(now) === Math.floor(due) ? 0 : Math.min(0.5, (now - Math.floor(now)) / air)
        this.from[i * 3] = this.a[i]!
        this.from[i * 3 + 1] = this.b[i]!
        this.from[i * 3 + 2] = this.h[i]!
      } else k += on1 / air
      off = true
      const to = this.to
      if (this.step[i]! < AIMED || k >= 1) {
        // it comes down as far ahead of its place as it will be left behind: half its time on the ground from there,
        // and as much further as the body still goes till then
        const lead = still ? 0 : ((1 - Math.min(1, k)) * air + how.down / 2) / on1
        const va = da + turned * (f * c + r * s)
        const vb = db + turned * (-f * s + r * c)
        if (this.step[i]! < AIMED) {
          const at = onto(on, ha + va * lead, hb + vb * lead)
          to[i * 3] = at.a
          to[i * 3 + 1] = at.b
          to[i * 3 + 2] = footing(on, to[i * 3]!, to[i * 3 + 1]!, here)
        }
      }
      if (k >= 1) {
        this.a[i] = to[i * 3]!
        this.b[i] = to[i * 3 + 1]!
        this.h[i] = to[i * 3 + 2]!
        this.step[i] = -1
        continue
      }
      this.step[i] = k
      const e = k * k * (3 - 2 * k)
      this.a[i] = this.from[i * 3]! + (to[i * 3]! - this.from[i * 3]!) * e
      this.b[i] = this.from[i * 3 + 1]! + (to[i * 3 + 1]! - this.from[i * 3 + 1]!) * e
      const low = this.from[i * 3 + 2]!
      this.h[i] = low + (to[i * 3 + 2]! - low) * e + Math.sin(Math.PI * k) * how.high * plan.knee * size
    }
    if (still && !off) this.settled = true
  }
}

/** From this share of its length on a leg is strained. */
const STRAINED = 0.965

/** Where a leg's joints go so that its ankle is at a place. */
export interface LegBend {
  knee: [number, number, number]
  ankle: [number, number, number]
  /** How far short of the place it falls (units): 0 within reach. */
  short: number
  /** It is nearly as straight, or as folded, as it goes. */
  strained: boolean
}

/** Bend a leg to (x, y, z) in the insect's own space: the knee stays on the side it is built on. Written into `out`. */
export function bendLeg(l: LegPlan, x: number, y: number, z: number, out: LegBend): LegBend {
  const [hx, hy, hz] = l.hip
  let dx = x - hx
  let dy = y - hy
  let dz = z - hz
  const far = Math.hypot(dx, dy, dz) || 1e-6
  dx /= far
  dy /= far
  dz /= far
  const most = (l.thigh + l.shin) * 0.9995
  const least = Math.abs(l.thigh - l.shin) + 1e-3
  const d = Math.min(most, Math.max(least, far))
  out.short = Math.abs(far - d)
  out.strained = far > most * STRAINED || far < least * (2 - STRAINED)
  const along = (l.thigh * l.thigh - l.shin * l.shin + d * d) / (2 * d)
  const aside = Math.sqrt(Math.max(0, l.thigh * l.thigh - along * along))
  let px = l.knee[0] - hx
  let py = l.knee[1] - hy
  let pz = l.knee[2] - hz
  // (a little up as well: a leg stretched towards its own knee still knows which way to fold)
  py += l.thigh * 0.06
  const k = px * dx + py * dy + pz * dz
  px -= dx * k
  py -= dy * k
  pz -= dz * k
  const p = Math.hypot(px, py, pz) || 1
  out.knee[0] = hx + dx * along + (px / p) * aside
  out.knee[1] = hy + dy * along + (py / p) * aside
  out.knee[2] = hz + dz * along + (pz / p) * aside
  out.ankle[0] = hx + dx * d
  out.ankle[1] = hy + dy * d
  out.ankle[2] = hz + dz * d
  return out
}
