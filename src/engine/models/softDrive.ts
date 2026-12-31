/**
 * What ears and tails do by themselves: a glad one's tail wags, ears twitch now and then. Degrees by which a part's place
 * of rest is moved; its spring (`SoftMotion`) goes after it. Pure numbers, no three.js.
 */
import { seededRandom } from '../util/random'
import { smooth } from './motion'

/** How a tail wags: degrees to each side, times a second; `up`: up and down, not to the sides. */
export interface Wag {
  deg: number
  freq: number
  up?: boolean
}
/** How an ear twitches: degrees back, once in so many seconds on average. */
export interface Twitch {
  deg: number
  every: number
}
/** A part with its spring (see `Hanging`). */
export interface Driven {
  freq: number
  damp: number
  most: number
  wag?: Wag
  twitch?: Twitch
}

/** Seconds one stays glad, over the first and the last of which the tail gets going and calms down. */
const GLAD = 2.5
const RISE = 0.2
const FADE = 1.4
/** Seconds between the twitches of two ears of one head, at least. */
const APART = 0.4
/** How far a spring goes after a push as long as one swing of it (a share of the push). */
const FLICK = 1.12

/** How far the end of a spring swings for each degree its place of rest does, `at` times a second (`air`: see `SoftMotion`). */
function follows(p: Driven, at: number, air: number): number {
  const r = at / p.freq
  const drag = 2 * p.damp * r
  return Math.hypot(1, drag * (1 - air)) / Math.hypot(1 - r * r, drag)
}

/** What a bend has to be for `deg` of it to be left once it is held under `most` (see `softLimit`). */
const beforeLimit = (deg: number, most: number): number => (most > 0 ? most * Math.atanh(Math.min(0.95, deg / most)) : 0)

interface Part {
  most: number
  wag: number
  /** Degrees the place of rest goes for each the end is to go. */
  gain: number
  wagFreq: number
  /** …and those of a twitch. */
  flicks: number
  every: number
  /** Seconds a twitch lasts, until the next one, and since this one began (past its end: none). */
  lasts: number
  wait: number
  since: number
}

export class SoftDrive {
  private readonly parts: Part[]
  private readonly random: () => number
  /** Seconds one is still glad, how much, how much of it shows, and for how long it has. */
  private left = 0
  private share = 0
  private level = 0
  private time = 0
  /** Seconds in which no other ear twitches. */
  private quiet = 0

  /** `seed`: of the row the twitches come from. */
  constructor(parts: readonly Driven[], air: number, seed: number) {
    this.random = seededRandom(seed)
    this.parts = parts.map((p) => {
      const every = p.twitch?.every ?? 0
      const lasts = 1 / p.freq
      return {
        most: p.most,
        wag: p.wag?.deg ?? 0,
        gain: p.wag ? 1 / follows(p, p.wag.freq, air) : 0,
        wagFreq: p.wag?.freq ?? 0,
        flicks: p.twitch ? beforeLimit(p.twitch.deg, p.most) / FLICK : 0,
        every,
        lasts,
        wait: every * this.random(),
        since: lasts,
      }
    })
  }

  /** Something gladdens it (0…1): it wears off by itself. Less than there is of it already changes nothing. */
  glad(share: number): void {
    if (share < this.share * this.fading()) return
    this.share = Math.min(1, share)
    this.left = GLAD
  }

  private fading(): number {
    return smooth(Math.min(1, this.left / FADE))
  }

  step(dt: number): void {
    this.left = Math.max(0, this.left - dt)
    const due = this.share * this.fading()
    this.level = Math.min(due, this.level + dt / RISE)
    this.time = this.level > 0 ? this.time + dt : 0
    this.quiet = Math.max(0, this.quiet - dt)
    for (const p of this.parts) {
      if (p.flicks <= 0) continue
      p.since = Math.min(p.lasts, p.since + dt)
      if ((p.wait -= dt) > 0 || this.quiet > 0) continue
      p.wait += p.every * (0.5 + this.random())
      p.since = 0
      this.quiet = p.lasts + APART
    }
  }

  /** Degrees part `i` is to be to its left, or up, by its wagging. */
  wag(i: number): number {
    const p = this.parts[i]!
    return this.level > 0 ? beforeLimit(p.wag * this.level, p.most) * p.gain * Math.sin(this.time * p.wagFreq * Math.PI * 2) : 0
  }

  /** …and back, by a twitch. */
  flick(i: number): number {
    const p = this.parts[i]!
    return p.since < p.lasts ? p.flicks * Math.sin((p.since / p.lasts) * Math.PI) ** 2 : 0
  }
}
