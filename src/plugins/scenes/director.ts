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
  /** The player is free for so long before anything begins, and at least so long before another teller comes (s). */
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
  /** Who has told something and has more to tell. */
  private here: string | null = null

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
    const group = this.next()
    this.waiting = this.waiting.filter((n) => !group.includes(n))
    const { teller } = group[0]!
    this.here = this.hasMore(teller) ? teller : null
    this.pause = this.here ? 0 : this.rules.between
    return group
  }

  /** They have something else to tell: a scene of its own, which comes next. */
  hasMore(teller: string): boolean {
    return this.waiting.some((n) => n.teller === teller)
  }

  private next(): T[] {
    const rank = (n: T) => {
      const i = this.rules.topics.indexOf(n.topic)
      return i < 0 ? this.rules.topics.length : i
    }
    const sorted = [...this.waiting].sort((a, b) => rank(a) - rank(b) || a.order - b.order)
    // whoever is here and has not finished goes on
    const first = sorted.find((n) => n.teller === this.here) ?? sorted[0]!
    // (one story goes in its order: what came after its question waits for it)
    const asked = new Set<string>()
    const together = sorted.filter((n) => {
      if (n.teller !== first.teller) return false
      if (!n.woven) asked.add(n.topic)
      return n.woven && !asked.has(n.topic)
    })
    return together.length ? together : [first]
  }
}
