/**
 * What someone with nothing to do does: every so often a stretch, a look at the sky, a yawn at night, a shiver in the
 * snow. Only which and when; the moves are the model's (`skinned.moves`). It decorates a frame and is not saved, so its
 * chances come from the entity's own row of numbers, not from the island's.
 */
import { seededRandom } from '@sdk'

/** What it is like where they stand. */
export interface Around {
  indoors: boolean
  night: boolean
  cold: boolean
  rain: boolean
  /** Something is in the hand. */
  busy: boolean
}

/** Moves and how likely each is (0: not here, not now). */
const GESTURES: ReadonlyArray<readonly [name: string, weight: (a: Around) => number]> = [
  ['peer', () => 1],
  ['roll', () => 0.8],
  ['rock', () => 1],
  ['stretch', (a) => (a.busy || (a.rain && !a.indoors) ? 0 : a.night ? 0.6 : 1)],
  ['skyward', (a) => (a.busy || a.indoors ? 0 : a.rain ? 0.6 : 1)],
  ['brush', (a) => (a.busy ? 0 : 0.9)],
  ['scratch', (a) => (a.busy ? 0 : 0.9)],
  ['yawn', (a) => (a.busy ? 0 : a.night ? 3 : 0.15)],
  ['shiver', (a) => (a.cold && !a.indoors && !a.busy ? 2.5 : 0)],
  ['warm', (a) => (a.cold && !a.indoors && !a.busy ? 2.5 : 0)],
  ['wipe', (a) => (a.rain && !a.indoors && !a.busy ? 4 : 0)],
]

export interface IdleRules {
  /** Seconds one stands before the first, then between them: at least so many, and up to so many more. */
  idleAfter: number
  idleEvery: number
  idleMore: number
}

export class Idler {
  private readonly random: () => number
  private wait = -1
  private last = ''
  /** The move being made, if any. */
  doing: string | null = null

  constructor(seed: number) {
    this.random = seededRandom(seed)
  }

  /** A frame of standing about. Returns the move to begin now, if it is time and there is one. */
  stand(dt: number, rules: IdleRules, around: Around, has: (move: string) => boolean): string | null {
    if (rules.idleEvery <= 0) return null
    if (this.wait < 0) this.wait = rules.idleAfter + this.random() * rules.idleMore
    if ((this.wait -= dt) > 0) return null
    this.wait = rules.idleEvery + this.random() * rules.idleMore
    let all = 0
    for (const [name, weight] of GESTURES) if (name !== this.last && has(name)) all += weight(around)
    let at = this.random() * all
    for (const [name, weight] of GESTURES) {
      if (name === this.last || !has(name)) continue
      if ((at -= weight(around)) >= 0) continue
      this.last = this.doing = name
      return name
    }
    return null
  }

  /** Something else to do: the wait starts over. Returns the move to break off, if one was being made. */
  busy(): string | null {
    const was = this.doing
    this.doing = null
    this.wait = -1
    return was
  }
}
