/**
 * An insect's posture: from where its body is and what it is about, where every bone of its model goes — feet stay
 * where they stand (`insectLegs`), the body leans with the ground under them, feelers feel about, wings beat, fold and
 * lie under their cases, a pill bug rolls up. For whatever shows insects: the island, a terrarium, a picture.
 *
 * It writes into the object of a rig (`api.render.models.rig`) and allocates nothing as it goes.
 */
import type { InsectDef } from '../engine/models/insect'
import type { RigDef } from '../engine/models/defs'
import type { InsectPose } from './insectPose'
import { between, euler, rotate, times, type Quat, type Vec } from './turns'
import { bendLeg, InsectFeet, insectPlan, ringAt, WAVE, type Footing, type LegBend, type LegPlan, type Steps } from './insectLegs'

/** What of three.js is touched. */
interface Spot {
  position: { set(x: number, y: number, z: number): unknown }
  quaternion: { set(x: number, y: number, z: number, w: number): unknown }
  scale: { set(x: number, y: number, z: number): unknown }
}
interface Turned {
  rotation: { set(x: number, y: number, z: number): unknown }
  visible: boolean
}
export interface InsectObject extends Spot {
  getObjectByName(name: string): unknown
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

/** A trunk it sits on: its middle; the footing tells how thick it is. */
export interface Trunk {
  x: number
  z: number
}

/** How soon the body takes to a new slope and height of the ground (a second). */
const FOLLOW = 14
/** No ground is steeper to it than this (radians). */
const STEEPEST = 1.1
/** It turns over between a trunk and the air in this long (s). */
const TURNS_OVER = 0.45
/** Wing cases open: up and outward, the ends apart (radians). */
const CASES = { up: 0.75, apart: 0.7, lift: 0.42 } as const
/** How far an oar sweeps (units of the leg's length). */
const OAR = 0.55
/** Feelers: how fast they feel (rad/s) and how far (radians). */
const FEEL = { rate: 2.7, wide: 0.3, up: 0.22, tip: 0.35, back: 0.7 } as const
/** How high a caterpillar's rings arch in turn (units). */
const ARCH = 1.5
/** …and how soon each follows (a second). */
const ARCHES = 26
/** A stub stretches and draws in by no more than this (× its length). */
const STUB = { most: 2, least: 0.4 } as const
const BREATH = 2.2

interface Limb {
  plan: LegPlan
  bones: Array<Spot | null>
  /** The toe in the insect's own space, drawn in for flight. */
  tucked: Vec
  /** The ring it is under, or -1. */
  ring: number
}
interface Link {
  bone: Spot
  at: Vec
}
interface Feeler {
  root: Link
  tip: Link
  side: 1 | -1
}

export class InsectBody {
  readonly feet: InsectFeet
  private readonly own: number
  private readonly limbs: Limb[]
  private readonly feelers: Feeler[] = []
  private readonly rings: Link[] = []
  private readonly tail: Link[] = []
  private readonly foot: Link[] = []
  private readonly soft: boolean
  private readonly head: Link | null
  private readonly abdomen: Link | null
  private readonly shell: Link | null
  private readonly cases: Array<{ bone: Spot; side: 1 | -1 }> = []
  private readonly wings: Array<{ part: Turned; side: 1 | -1; rest: readonly [number, number]; hidden: boolean }> = []
  /** Slope and height of the ground as the body has taken to it. */
  private slope = 0
  private bank = 0
  private rise = NaN
  /** The most any foot fell short of its place in the last frame (blocks): 0 while no leg is overstretched. */
  short = 0
  /** Where its origin came to be, in the world. */
  readonly at: Vec = [0, 0, 0]
  // (worked in, frame after frame)
  private readonly q: Quat = [0, 0, 0, 1]
  private readonly lean: Quat = [0, 0, 0, 1]
  private readonly turn: Quat = [0, 0, 0, 1]
  private readonly headQ: Quat = [0, 0, 0, 1]
  private readonly v: Vec = [0, 0, 0]
  private readonly hip: Vec = [0, 0, 0]
  private readonly bend: LegBend = { knee: [0, 0, 0], ankle: [0, 0, 0], short: 0, strained: false }

  constructor(
    readonly object: InsectObject,
    def: InsectDef,
    rig?: Pick<RigDef, 'parts' | 'scale'>,
  ) {
    this.own = 1 / (rig?.scale ?? 1)
    const plan = insectPlan(def)
    this.feet = new InsectFeet(plan)
    const bone = (name: string) => (object.getObjectByName(name) ?? null) as Spot | null
    const link = (name: string): Link | null => {
      const at = def.bones.find((b) => b.name === name)?.at
      const found = at && bone(name)
      return found ? { bone: found, at: [...at] } : null
    }
    const rings = def.bones.filter((b) => b.name.startsWith('ring'))
    this.soft = plan.legs.some((l) => l.use === 'soft')
    this.limbs = plan.legs.map((l) => {
      const s = l.side > 0 ? 'R' : 'L'
      const back = l.toe[0] < l.hip[0] ? 1 : 0.35
      return {
        plan: l,
        ring: rings.length ? ringAt(rings, l.hip[0]) : -1,
        bones: l.stub ? [bone(`leg${s}${l.i}`)] : [bone(`leg${s}${l.i}`), bone(`shin${s}${l.i}`), bone(`foot${s}${l.i}`)],
        tucked: [
          l.hip[0] + (l.toe[0] - l.hip[0]) * 0.45 - back * l.shin * 0.35,
          l.hip[1] - (l.hip[1] - l.toe[1]) * 0.62,
          l.hip[2] + (l.toe[2] - l.hip[2]) * 0.42,
        ],
      }
    })
    def.feelers.forEach((f, i) => {
      for (const side of [1, -1] as const) {
        const s = side > 0 ? 'R' : 'L'
        const [root, tip] = [bone(`feeler${s}${i}`), bone(`tip${s}${i}`)]
        const at = (k: number): Vec => [f.points[k]![0], f.points[k]![1], f.points[k]![2] * side]
        if (root && tip) this.feelers.push({ root: { bone: root, at: at(0) }, tip: { bone: tip, at: at(f.elbow) }, side })
      }
    })
    for (const [name, list] of [
      ['ring', this.rings],
      ['tail', this.tail],
      ['foot', this.foot],
    ] as const)
      for (let i = 0; ; i++) {
        const l = link(`${name}${i}`)
        if (!l) break
        list.push(l)
      }
    this.head = link('head')
    if (this.head) for (let i = 0; i < 3; i++) this.headAt[i as 0] = this.head.at[i as 0]
    this.abdomen = link('abdomen')
    this.shell = link('shell')
    for (const side of [1, -1] as const) {
      const c = bone(side > 0 ? 'caseR' : 'caseL')
      if (c) this.cases.push({ bone: c, side })
      const name = side > 0 ? 'wingR' : 'wingL'
      const part = (object.getObjectByName(name) ?? null) as Turned | null
      const own = rig?.parts.find((p) => p.name === name)
      if (part) this.wings.push({ part, side, rest: [own?.turn?.[0] ?? 0, own?.turn?.[1] ?? 0], hidden: own?.hidden ?? false })
    }
  }

  /** Is the model there yet (it loads by itself, and its bones come with it)? */
  static ready(object: InsectObject, def: InsectDef): boolean {
    return !!object.getObjectByName(def.legs.length ? 'legR0' : (def.bones[0]?.name ?? 'body'))
  }

  /** Put down at once where the pose is: just come, or taken somewhere else. */
  settle(p: InsectPose, on: Footing): void {
    this.feet.stand(p.a, p.b, p.heading, p.size, on)
    this.rise = NaN
  }

  /** Show the pose. On a trunk the place goes round it. */
  show(p: InsectPose, dt: number, on: Footing, steps: Steps, trunk: Trunk | null = null): void {
    const { feet, q, lean } = this
    const unit = p.size
    const lets = (trunk !== null) !== this.onTrunk
    if (lets) {
      // heights are over the bark there, and over the ground here
      this.onTrunk = trunk !== null
      this.rise = NaN
      feet.stand(p.a, p.b, p.heading, unit, on)
    }
    // in the air its feet go with it, where it will stand if it comes down (leaving the ground, they stand as long as they can)
    if (p.air > 0.6 || (p.air > 0 && p.air < this.aloft) || p.row >= 0) feet.stand(p.a, p.b, p.heading, unit, on)
    else if (p.curl < 0.02) feet.go(dt, p.a, p.b, p.heading, unit, on, steps)

    this.aloft = p.air

    // the ground under it: the plane its feet stand on
    this.ground(p, on)
    const k = Number.isNaN(this.rise) ? 1 : 1 - Math.exp(-FOLLOW * dt)
    if (Number.isNaN(this.rise)) this.rise = this.level
    this.rise += (this.level - this.rise) * k
    this.slope += (this.slopeTo - this.slope) * k
    this.bank += (this.bankTo - this.bank) * k

    const flat = 1 - p.air
    euler(p.yaw, p.pitch + this.slope * flat, p.roll + this.bank * flat, lean)
    const ball = p.curl > 0 ? this.rollUp(p.curl) : 0
    const high = this.rise + p.high - p.low * feet.plan.knee * unit
    const sin = Math.sin(p.heading)
    const cos = Math.cos(p.heading)
    euler(p.heading - Math.PI / 2, 0, 0, q)
    if (trunk) {
      const angle = -p.a * on.curve
      const r = 1 / on.curve + high
      this.at[0] = trunk.x + Math.sin(angle) * r
      this.at[1] = p.b
      this.at[2] = trunk.z + Math.cos(angle) * r
      // (its up is out of the bark, ahead of it is up the trunk)
      this.turn[0] = 0
      this.turn[1] = Math.SQRT1_2
      this.turn[2] = Math.SQRT1_2
      this.turn[3] = 0
      const round = this.headQ
      round[0] = 0
      round[1] = Math.sin(angle / 2)
      round[2] = 0
      round[3] = Math.cos(angle / 2)
      times(times(round, this.turn, this.turn), q, q)
    } else {
      this.at[0] = p.a
      this.at[1] = high
      this.at[2] = p.b
    }
    times(q, lean, q)
    this.turnOver(q, lets, dt)
    this.object.position.set(this.at[0], this.at[1], this.at[2])
    this.object.quaternion.set(q[0], q[1], q[2], q[3])
    // (the rig is drawn at its own scale inside)
    const big = unit * this.own
    this.object.scale.set(big * p.stretch, big, big * (2 - p.stretch))

    const breath = Math.sin(p.t * BREATH)
    this.clasp(p, on, sin, cos)
    this.trunkOf(p, breath, 1 - steps.down, dt)
    this.legs(p, on, sin, cos, high, ball)
    this.feelAbout(p)
    this.wingsOf(p)
  }

  private readonly drawn: Quat = [0, 0, 0, 1]
  private onTrunk = false
  /** How much it was in the air in the last frame. */
  private aloft = 0
  private over = 0
  /** Letting go of a trunk (or settling on one) it turns over, not at once. */
  private turnOver(q: Quat, lets: boolean, dt: number): void {
    const { drawn } = this
    if (lets) this.over = this.shown ? 1 : 0
    this.shown = true
    this.over = Math.max(0, this.over - dt / TURNS_OVER)
    if (this.over > 0) {
      const same = q[0] * drawn[0] + q[1] * drawn[1] + q[2] * drawn[2] + q[3] * drawn[3] < 0 ? -1 : 1
      const k = Math.min(1, (1 - this.over) ** 2 + dt * 4)
      for (let i = 0; i < 4; i++) q[i as 0] = drawn[i as 0] + (q[i as 0] * same - drawn[i as 0]) * k
      const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1
      for (let i = 0; i < 4; i++) q[i as 0] /= l
    }
    for (let i = 0; i < 4; i++) drawn[i as 0] = q[i as 0]
  }
  private shown = false

  private level = 0
  private slopeTo = 0
  private bankTo = 0

  /** The plane under the feet that count (least squares), or under the body where it has none. */
  private ground(p: InsectPose, on: Footing): void {
    const { feet } = this
    const { legs } = feet.plan
    let n = 0
    let sh = 0
    let sff = 0
    let srr = 0
    let sfh = 0
    let srh = 0
    let sf = 0
    let sr = 0
    for (let i = 0; i < legs.length; i++) {
      const l = legs[i]!
      if (l.use === 'hold') continue
      // (a foot in the air is over its last ground)
      const h = feet.step[i]! >= 0 ? on.height(feet.a[i]!, feet.b[i]!) : feet.h[i]!
      const f = l.toe[0]
      const r = l.toe[2]
      n++
      sh += h
      sf += f
      sr += r
      sff += f * f
      srr += r * r
      sfh += f * h
      srh += r * h
    }
    if (n < 4) {
      const u = p.size * 6
      const s = Math.sin(p.heading) * u
      const c = Math.cos(p.heading) * u
      const front = on.height(p.a + s, p.b + c)
      const behind = on.height(p.a - s, p.b - c)
      this.level = (front + behind + 2 * on.height(p.a, p.b)) / 4
      this.slopeTo = Math.atan((front - behind) / (2 * u))
      this.bankTo = Math.atan((on.height(p.a - c, p.b + s) - on.height(p.a + c, p.b - s)) / (2 * u)) * -1
      return
    }
    const mean = sh / n
    const fm = sf / n
    const slope = (sfh - fm * sh) / Math.max(1e-6, sff - fm * sf)
    const bank = (srh - (sr / n) * sh) / Math.max(1e-6, srr)
    this.level = mean - slope * fm
    // (on a trunk the feet are round its sides: the body comes down to it, as far as the belly lets it)
    if (on.curve > 0) {
      let sunk = 0
      const across = Math.cos(p.heading) * p.size
      for (let i = 0; i < legs.length; i++) {
        const l = legs[i]!
        if (l.use === 'hold') continue
        // (a soft body lies round it along its length: only how far apart the feet are counts)
        const aside = this.soft ? l.toe[2] * across : feet.a[i]! - p.a
        sunk += (1 - Math.cos(aside * on.curve)) / on.curve / n
      }
      this.level -= Math.min(sunk, feet.plan.belly * p.size * 0.8)
    }
    const most = (x: number) => Math.min(STEEPEST, Math.max(-STEEPEST, x))
    this.slopeTo = most(Math.atan(slope / p.size))
    this.bankTo = -most(Math.atan(bank / p.size))
  }

  private legs(p: InsectPose, on: Footing, sin: number, cos: number, high: number, ball: number): void {
    const { feet, v, bend, turn, lean } = this
    this.short = 0
    for (let i = 0; i < this.limbs.length; i++) {
      const { plan: l, bones, tucked, ring } = this.limbs[i]!
      const lift = ring >= 0 ? this.lifts[ring]! : 0
      if (l.use === 'hold') this.held(l, p, v)
      else {
        // where its toe is, seen from the body
        let da = feet.a[i]! - p.a
        const db = feet.b[i]! - p.b
        let sunk = 0
        if (on.curve > 0) {
          const round = da * on.curve
          sunk = (1 - Math.cos(round)) / on.curve
          da = Math.sin(round) / on.curve
        }
        v[0] = da * sin + db * cos
        v[1] = feet.h[i]! - sunk - high
        v[2] = -da * cos + db * sin
        rotate(v, lean, true)
        v[0] /= p.size * p.stretch
        v[1] = v[1] / p.size + l.toe[1]
        v[2] /= p.size * (2 - p.stretch)
        if (p.row >= 0) this.rowing(l, p.row, v)
        if (p.air > 0) {
          // a spring still stands while its leg reaches, then trails behind
          const far = Math.hypot(v[0] - l.hip[0], v[1] - l.hip[1], v[2] - l.hip[2])
          const all = (l.thigh + l.shin) * 0.98
          const gone = l.use === 'spring' ? smooth(0.55, 1, p.air) * (far > all * 0.9 ? 1 : 0.35) : p.air
          const back = l.use === 'spring' ? 1 : 0
          v[0] += ((back ? l.hip[0] - all * 0.86 : tucked[0]) - v[0]) * gone
          v[1] += ((back ? l.hip[1] - all * 0.32 : tucked[1]) - v[1]) * gone
          v[2] += ((back ? l.hip[2] + l.side * all * 0.12 : tucked[2]) - v[2]) * gone
        }
      }
      if (p.clean > 0 && l.i === 0 && l.use !== 'hold') {
        // the forelegs together before its face, one over the other
        const rub = Math.sin(p.t * 13 + l.side * 0.9)
        const x = Math.max(l.hip[0], this.head?.at[0] ?? l.hip[0]) + l.shin * (0.75 + 0.12 * rub)
        v[0] += (x - v[0]) * p.clean
        v[1] += (l.hip[1] - l.thigh * 0.05 + l.shin * 0.1 * rub - v[1]) * p.clean
        v[2] += (l.side * (0.5 + 0.35 * rub) - v[2]) * p.clean
      }
      const root = bones[0]
      if (!root) continue
      if (l.stub) {
        const { hip } = this
        hip[0] = l.hip[0]
        hip[1] = l.hip[1] + lift
        hip[2] = l.hip[2]
        this.bowed(hip)
        const x = v[0] - hip[0]
        const y = v[1] - hip[1]
        const z = v[2] - hip[2]
        between(l.toe[0] - l.hip[0], l.toe[1] - l.hip[1], l.toe[2] - l.hip[2], x, y, z, turn)
        root.position.set(hip[0], hip[1], hip[2])
        root.quaternion.set(turn[0], turn[1], turn[2], turn[3])
        const size = Math.max(0.01, 1 - ball) * Math.min(STUB.most, Math.max(STUB.least, Math.hypot(x, y, z) / l.thigh))
        root.scale.set(size, size, size)
        continue
      }
      bendLeg(l, v[0] + l.ankle[0] - l.toe[0], v[1] + l.ankle[1] - l.toe[1], v[2] + l.ankle[2] - l.toe[2], bend)
      feet.strained[i] = bend.strained ? 1 : 0
      if (p.air <= 0 && feet.step[i]! < 0) this.short = Math.max(this.short, bend.short * p.size)
      if (p.sing > 0 && l.use === 'spring') {
        // the thigh rasps against the wings
        const by = p.sing * 0.16 * Math.sin(p.t * 46 + l.side)
        bend.knee[0] += by * l.thigh * 0.5
        bend.knee[1] += by * l.thigh * 0.8
      }
      const { knee, ankle } = bend
      between(l.knee[0] - l.hip[0], l.knee[1] - l.hip[1], l.knee[2] - l.hip[2], knee[0] - l.hip[0], knee[1] - l.hip[1], knee[2] - l.hip[2], turn)
      root.position.set(l.hip[0], l.hip[1], l.hip[2])
      root.quaternion.set(turn[0], turn[1], turn[2], turn[3])
      between(l.ankle[0] - l.knee[0], l.ankle[1] - l.knee[1], l.ankle[2] - l.knee[2], ankle[0] - knee[0], ankle[1] - knee[1], ankle[2] - knee[2], turn)
      bones[1]?.position.set(knee[0], knee[1], knee[2])
      bones[1]?.quaternion.set(turn[0], turn[1], turn[2], turn[3])
      // the foot lies as the ground does; in the air it hangs from the shin
      const hang = l.use === 'hold' ? 1 : Math.max(p.air, p.clean * (l.i === 0 ? 1 : 0))
      const foot = bones[2]
      if (!foot) continue
      foot.position.set(ankle[0], ankle[1], ankle[2])
      for (let j = 0; j < 3; j++) turn[j as 0] *= hang
      turn[3] = 1 - hang + turn[3] * hang
      const w = Math.hypot(turn[0], turn[1], turn[2], turn[3]) || 1
      foot.quaternion.set(turn[0] / w, turn[1] / w, turn[2] / w, turn[3] / w)
    }
  }

  /** Forelegs held up before the chest: they sway, and now and then reach out. */
  private held(l: LegPlan, p: InsectPose, v: Vec): void {
    const reach = Math.max(0, Math.sin(p.t * 0.63 + 1) - 0.93) * 14 * (1 - p.back)
    v[0] = l.toe[0] + Math.sin(p.t * 1.1 + l.side * 0.4) * 0.35 + reach * l.shin * 0.5
    v[1] = l.toe[1] + Math.sin(p.t * 1.7) * 0.25 + reach * l.shin * 0.2
    v[2] = l.toe[2]
  }

  /** On the water: the oars push back and are brought forward, the other feet rest on it. */
  private rowing(l: LegPlan, at: number, v: Vec): void {
    v[0] = l.toe[0]
    v[1] = l.toe[1]
    v[2] = l.toe[2]
    if (l.use !== 'oar') return
    const push = at < 0.35 ? smooth(0, 0.35, at) : 1 - smooth(0.4, 1, at)
    v[0] += (0.35 - push) * OAR * (l.thigh + l.shin)
    v[1] += at > 0.4 ? Math.sin(((at - 0.4) / 0.6) * Math.PI) * l.shin * 0.25 : 0
  }

  private readonly lifts = new Float32Array(24)

  /** Rings of a pill bug bent round into a ball (0…1); how much of the way it is there. */
  private rollUp(curl: number): number {
    const { rings, v, turn } = this
    const n = rings.length
    if (n < 3) return 0
    const gap = Math.abs(rings[1]!.at[0] - rings[0]!.at[0])
    const each = (curl * 2 * Math.PI) / (n + 1)
    const near = gap * (1 - 0.4 * curl)
    const middle = (n - 1) / 2
    for (let i = 0; i < n; i++) {
      // from the middle ring out to both ends, every one bent on by as much as the last
      const from = i - middle
      const angle = -from * each
      const round = each > 1e-4 ? near / each : 0
      v[0] = each > 1e-4 ? Math.sin(from * each) * round : from * near
      v[1] = each > 1e-4 ? (Math.cos(from * each) - 1) * round : 0
      euler(0, angle, 0, turn)
      const { bone, at } = rings[i]!
      const middleX = (rings[0]!.at[0] + rings[n - 1]!.at[0]) / 2
      bone.position.set(middleX + v[0], at[1] + v[1] + this.ballHigh * curl, at[2])
      bone.quaternion.set(turn[0], turn[1], turn[2], turn[3])
      if (i === n - 1 && this.head) {
        // its head goes in with the last
        const { bone: head, at: own } = this.head
        const w = this.v
        w[0] = own[0] - at[0]
        w[1] = own[1] - at[1] - curl * 1.5
        w[2] = 0
        rotate(w, turn)
        const inX = middleX + Math.sin(from * each) * (each > 1e-4 ? round : 0) + (each > 1e-4 ? 0 : from * near)
        const inY = at[1] + (each > 1e-4 ? (Math.cos(from * each) - 1) * round : 0) + this.ballHigh * curl
        head.position.set(inX + w[0], inY + w[1], own[2])
        head.quaternion.set(turn[0], turn[1], turn[2], turn[3])
        const small = 1 - 0.75 * curl
        head.scale.set(small, small, small)
      }
    }
    return curl
  }

  /** How much a pill bug's back rises as it rolls up (units): the ball stands on the ground. */
  private get ballHigh(): number {
    const n = this.rings.length
    const gap = Math.abs(this.rings[1]!.at[0] - this.rings[0]!.at[0])
    // (the plates' own height stands out of the ring all round: as much below as above)
    return ((gap * 0.6) / ((2 * Math.PI) / (n + 1))) * 2 + 4.6
  }

  /** Where its head is. */
  private readonly headAt: Vec = [0, 0, 0]
  /** A soft body lies round what it is on: how it is rounded (1 / units; 0: flat), and which way it goes there. */
  private round = 0
  private ahead = 1
  private aside = 0
  private readonly bow: Quat = [0, 0, 0, 1]
  private clasp(p: InsectPose, on: Footing, sin: number, cos: number): void {
    this.round = this.soft && this.onTrunk ? on.curve * p.size : 0
    this.ahead = cos
    this.aside = sin
    if (this.round > 0) return
    this.bow[0] = this.bow[2] = 0
    this.bow[3] = 1
  }

  /** A place in a soft body, moved to where it is round the trunk; `bow` is the turn that goes with it. */
  private bowed(v: Vec): void {
    const { round, ahead, aside, bow } = this
    if (round <= 0) return
    // (along the bark and across it, seen from its middle)
    const angle = (v[0] * aside - v[2] * ahead) * round
    const up = v[0] * ahead + v[2] * aside
    const far = 1 / round + v[1]
    const across = Math.sin(angle) * far
    v[0] = across * aside + up * ahead
    v[1] = Math.cos(angle) * far - 1 / round
    v[2] = up * aside - across * ahead
    const half = Math.sin(angle / 2)
    bow[0] = -ahead * half
    bow[1] = 0
    bow[2] = -aside * half
    bow[3] = Math.cos(angle / 2)
  }

  /** What is between the legs: abdomen, tail, rings, a snail's foot, the head. */
  private trunkOf(p: InsectPose, breath: number, air: number, dt: number): void {
    const { turn, headQ, v, bow } = this
    if (this.abdomen) {
      euler(0, breath * 0.03 - p.air * 0.12, 0, turn)
      const { bone, at } = this.abdomen
      bone.position.set(at[0], at[1], at[2])
      bone.quaternion.set(turn[0], turn[1], turn[2], turn[3])
    }
    for (let i = 1; i < this.tail.length; i++) {
      // (a long abdomen bends a little behind the turns, and hangs)
      const { bone, at } = this.tail[i]!
      const from = this.tail[i - 1]!.at
      const by = Math.sin(p.t * 1.3 - i) * 0.05
      const long = from[0] - at[0]
      bone.position.set(at[0], at[1] + by * long * i, at[2] + Math.sin(p.t * 0.9 - i * 0.8) * 0.04 * long * i - p.roll * long * 0.12 * i)
      euler(0, -by, 0, turn)
      bone.quaternion.set(turn[0], turn[1], turn[2], turn[3])
    }
    if (this.rings.length && p.curl <= 0) {
      for (let i = 0; i < this.rings.length; i++) {
        const { bone, at } = this.rings[i]!
        const due = this.feet.cycle - i * WAVE
        const k = (due - Math.floor(due)) / air
        const lift = this.soft && !this.feet.settled && k < 1 ? Math.sin(Math.PI * k) * ARCH : 0
        this.lifts[i]! += (lift - this.lifts[i]!) * (1 - Math.exp(-ARCHES * dt))
        v[0] = at[0]
        v[1] = at[1] + this.lifts[i]!
        v[2] = at[2]
        this.bowed(v)
        bone.position.set(v[0], v[1], v[2])
        bone.quaternion.set(bow[0], bow[1], bow[2], bow[3])
      }
    }
    for (let i = 0; i < this.foot.length; i++) {
      // a snail's foot: a ripple runs along it, its front feels to the sides
      const { bone, at } = this.foot[i]!
      const front = i === this.foot.length - 1 ? 1 : 0
      bone.position.set(at[0] + (p.stretch - 1) * at[0], at[1] + Math.max(0, Math.sin(p.t * 3 - i * 1.6)) * 0.12, at[2] + front * p.look * 3)
      euler(-front * p.look * 0.6, 0, 0, turn)
      bone.quaternion.set(turn[0], turn[1], turn[2], turn[3])
      if (this.shell) {
        // (drawn in, it is all under its shell)
        const x = this.shell.at[0] + (at[0] - this.shell.at[0]) * (1 - 0.62 * p.curl)
        const k = 1 - 0.55 * p.curl
        if (p.curl > 0) bone.position.set(x, at[1], at[2])
        bone.scale.set(k, k, k)
      }
    }
    if (this.shell) {
      euler(0, breath * 0.025, Math.sin(p.t * 0.8) * 0.03, turn)
      const { bone, at } = this.shell
      bone.position.set(at[0], at[1] - p.low * 3 - p.curl * at[1] * 0.75, at[2])
      bone.quaternion.set(turn[0], turn[1], turn[2], turn[3])
    }
    euler(-p.look, p.clean * 0.18 * Math.sin(p.t * 6.5) - p.clean * 0.15, 0, headQ)
    if (this.head && p.curl <= 0) {
      const { bone, at } = this.head
      v[0] = at[0]
      v[1] = at[1] + (this.rings.length ? this.lifts[this.rings.length - 1]! : 0)
      v[2] = at[2]
      this.bowed(v)
      times(bow, headQ, headQ)
      bone.position.set(v[0], v[1], v[2])
      bone.quaternion.set(headQ[0], headQ[1], headQ[2], headQ[3])
      bone.scale.set(1, 1, 1)
      this.headAt[0] = v[0]
      this.headAt[1] = v[1]
      this.headAt[2] = v[2]
    }
  }

  /** Feelers sweep by turns, each at its own pace, and lie back when it runs for its life. */
  private feelAbout(p: InsectPose): void {
    const { v, turn, lean, headQ } = this
    const hidden = p.curl > 0.3 ? 0.01 : 1
    for (const f of this.feelers) {
      const s = f.side
      const t = p.t * FEEL.rate + (s > 0 ? 0 : 1.9)
      const wide = (Math.sin(t) + 0.45 * Math.sin(t * 2.3 + 1)) * FEEL.wide * p.feel
      const up = (Math.sin(t * 1.37 + 0.6) + 0.3 * Math.sin(t * 3.1)) * FEEL.up * p.feel
      // (back: both swing outwards and to the tail)
      euler(-s * (wide + p.back * FEEL.back), up + p.back * 0.25, 0, turn)
      const { head, headAt } = this
      v[0] = f.root.at[0] - (head?.at[0] ?? 0)
      v[1] = f.root.at[1] - (head?.at[1] ?? 0)
      v[2] = f.root.at[2] - (head?.at[2] ?? 0)
      if (head) {
        rotate(v, headQ)
        times(headQ, turn, turn)
      }
      const x = v[0] + headAt[0]
      const y = v[1] + headAt[1]
      const z = v[2] + headAt[2] + (this.foot.length ? p.look * 3 : 0)
      f.root.bone.position.set(x, y, z)
      f.root.bone.quaternion.set(turn[0], turn[1], turn[2], turn[3])
      f.root.bone.scale.set(hidden, hidden, hidden)
      v[0] = f.tip.at[0] - f.root.at[0]
      v[1] = f.tip.at[1] - f.root.at[1]
      v[2] = f.tip.at[2] - f.root.at[2]
      rotate(v, turn)
      f.tip.bone.position.set(x + v[0] * hidden, y + v[1] * hidden, z + v[2] * hidden)
      const flick = Math.sin(t * 1.9 + 2) * FEEL.tip * p.feel
      euler(-s * flick * 0.6, flick - p.back * 0.3, 0, lean)
      times(turn, lean, turn)
      f.tip.bone.quaternion.set(turn[0], turn[1], turn[2], turn[3])
      f.tip.bone.scale.set(hidden, hidden, hidden)
    }
  }

  private wingsOf(p: InsectPose): void {
    for (const { part, side, rest, hidden } of this.wings) {
      const out = hidden ? smooth(0.35, 1, p.open) : 1
      part.visible = out > 0.02
      const spread = hidden ? out : p.spread
      // (folded under the cases they lie along the back)
      const folded = hidden ? -1.25 * side : rest[1]
      part.rotation.set(rest[0] * (1 - spread) - p.wing * side, folded * (1 - spread), 0)
    }
    for (const { bone, side } of this.cases) {
      const o = smooth(0, 0.7, p.open)
      euler(side * CASES.apart * o, -CASES.lift * o, -side * CASES.up * o, this.turn)
      bone.quaternion.set(this.turn[0], this.turn[1], this.turn[2], this.turn[3])
    }
  }
}
