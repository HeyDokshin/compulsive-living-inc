/**
 * What someone with nothing to do does: every so often a stretch, a look at the sky, a yawn at night, a shiver in the
 * snow. Only which and when; the moves are the model's (`skinned.moves`). It decorates a frame and is not saved, so its
 * chances come from a row of numbers of one's own, not from the island's.
 */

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
const WEIGHTS: ReadonlyArray<readonly [name: string, weight: (a: Around) => number]> = [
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

/** Every move one may have habits of. */
export const GESTURES: readonly string[] = WEIGHTS.map(([name]) => name)

/** What one does more or less than others do, as the content gives it (without: as everyone). */
export interface Habits {
  /** So many times as often (2: twice; 0: never does anything). */
  tempo?: number
  /** Move → so many times as likely (0: never). When it is made at all, everyone has in common. */
  moves?: Readonly<Record<string, number>>
}

/**
 * The most a `tempo` may be: at twice as often the shortest wait, half of `characters.idleEvery` (7 s), still has room for
 * the longest gesture (`skyward`, 3.4 s); any oftener and one would break off another.
 */
export const MOST_TEMPO = 2

export interface IdleRules {
  /** Seconds one stands before the first, then between them: at least so many, and up to so many more. */
  idleAfter: number
  idleEvery: number
  idleMore: number
}

export class Idler {
  private wait = -1
  private last = ''
  /** The move being made, if any. */
  doing: string | null = null

  /** `random`: one's own row of numbers. */
  constructor(private readonly random: () => number) {}

  /** A frame of standing about. Returns the move to begin now, if it is time and there is one. */
  stand(dt: number, rules: IdleRules, around: Around, has: (move: string) => boolean, habits?: Habits): string | null {
    if (rules.idleEvery <= 0) return null
    if (this.wait < 0) this.wait = rules.idleAfter + this.random() * rules.idleMore
    if ((this.wait -= dt * (habits?.tempo ?? 1)) > 0) return null
    this.wait = rules.idleEvery + this.random() * rules.idleMore
    const moves = habits?.moves
    let all = 0
    for (const [name, weight] of WEIGHTS) if (name !== this.last && has(name)) all += weight(around) * (moves?.[name] ?? 1)
    let at = this.random() * all
    for (const [name, weight] of WEIGHTS) {
      if (name === this.last || !has(name)) continue
      if ((at -= weight(around) * (moves?.[name] ?? 1)) >= 0) continue
      this.last = this.doing = name
      return name
    }
    // nothing but the one just made is left to make: it may come again, a wait later
    this.last = ''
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
