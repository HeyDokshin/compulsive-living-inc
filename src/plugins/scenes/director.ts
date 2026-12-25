/**
 * Whose turn it is to be told (pure, tested in tests/plugins/scenes/director.test.ts). News waits until the player has
 * been free for a little; then everything one teller has to say is told at once. What cannot be woven (a scene with
 * a question or a task) comes on its own, after a pause.
 */
export interface Told {
  /** The same news told again before its turn takes the place of what was told first. */
  key: string
  topic: string
  teller: string
  order: number
  /** May it be woven with others of the same teller? */
  woven: boolean
}

export interface DirectorRules {
  /** The player is free for so long before anything begins, and at least so long between one performance and the next (s). */
  gatherFor: number
  between: number
  /** Which topics come first; those not named come last. */
  topics: readonly string[]
}

export class Director<T extends Told> {
  private waiting: T[] = []
  /** For how long the player has been free with something waiting to be told, and how much of the pause is left (s). */
  private calm = 0
  private pause = 0

  constructor(private rules: DirectorRules) {}

  /** News to tell; what it takes the place of, if anything. */
  tell(news: T): T | undefined {
    if (!this.waiting.length) this.calm = 0
    const i = this.waiting.findIndex((n) => n.key === news.key)
    if (i < 0) return void this.waiting.push(news)
    const [was] = this.waiting.splice(i, 1, news)
    return was
  }

  /** `dt` more seconds, the player `free` or not: what is performed now (null: nothing yet). */
  tick(dt: number, free: boolean): T[] | null {
    if (free) this.pause -= dt
    if (!free) this.calm = 0
    if (!free || !this.waiting.length) return null
    this.calm += dt
    if (this.calm < this.rules.gatherFor || this.pause > 0) return null
    this.calm = 0
    this.pause = this.rules.between
    const group = this.next()
    this.waiting = this.waiting.filter((n) => !group.includes(n))
    return group
  }

  private next(): T[] {
    const rank = (n: T) => {
      const i = this.rules.topics.indexOf(n.topic)
      return i < 0 ? this.rules.topics.length : i
    }
    const sorted = [...this.waiting].sort((a, b) => rank(a) - rank(b) || a.order - b.order)
    const first = sorted[0]!
    const together = sorted.filter((n) => n.woven && n.teller === first.teller)
    return together.length ? together : [first]
  }
}
