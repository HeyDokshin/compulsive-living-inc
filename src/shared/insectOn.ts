/** What an insect is on, as its body takes to it: the plane under its feet, and the bark a soft body lies round (pure). */
import { footing, type Footing, type InsectFeet } from './insectLegs'
import type { InsectPose } from './insectPose'
import type { Quat, Vec } from './turns'

/** No ground is steeper to it than this (radians). */
const STEEPEST = 1.1
const within = (x: number) => Math.min(STEEPEST, Math.max(-STEEPEST, x))

export class Plane {
  /** How high it is under the body (blocks), how it slopes ahead and to the side (radians). */
  level = 0
  slope = 0
  bank = 0

  /** `soft`: the body bends along what it is on (a caterpillar's). */
  constructor(private readonly soft: boolean) {}

  /** The plane under the feet that count (least squares), or under the body where it has none. */
  under(p: InsectPose, feet: InsectFeet, on: Footing): void {
    const { legs } = feet.plan
    const here = on.height(p.a, p.b)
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
      const h = feet.step[i]! >= 0 ? footing(on, feet.a[i]!, feet.b[i]!, here) : feet.h[i]!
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
      const front = footing(on, p.a + s, p.b + c, here)
      const behind = footing(on, p.a - s, p.b - c, here)
      this.level = (front + behind + 2 * here) / 4
      this.slope = Math.atan((front - behind) / (2 * u))
      this.bank = Math.atan((footing(on, p.a - c, p.b + s, here) - footing(on, p.a + c, p.b - s, here)) / (2 * u)) * -1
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
    this.slope = within(Math.atan(slope / p.size))
    this.bank = -within(Math.atan(bank / p.size))
  }
}

/** How a soft body lies on a trunk: bent round it. */
export class Clasp {
  /** The turn that goes with the place last bent. */
  readonly turn: Quat = [0, 0, 0, 1]
  /** How rounded the trunk is (1 / units; 0: flat ground), and which way the body goes on it. */
  private round = 0
  private ahead = 1
  private aside = 0

  lie(round: number, sin: number, cos: number): void {
    this.round = round
    this.ahead = cos
    this.aside = sin
    if (round > 0) return
    this.turn[0] = this.turn[2] = 0
    this.turn[3] = 1
  }

  /** A place in the straight body, moved to where it is round the trunk. */
  bend(v: Vec): void {
    const { round, ahead, aside, turn } = this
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
    turn[0] = -ahead * half
    turn[2] = -aside * half
    turn[3] = Math.cos(angle / 2)
  }
}
