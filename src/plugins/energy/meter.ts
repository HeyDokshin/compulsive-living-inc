/** How much one has eaten (pure). */
export interface Eaten {
  /** Portions inside, not yet spent. */
  eaten: number
}

/** Eat one portion; false: no room for it. */
export function eat(e: Eaten, max: number): boolean {
  if (e.eaten >= max) return false
  e.eaten++
  return true
}

/** Spend so many portions; false (and nothing spent): there aren't as many. */
export function spend(e: Eaten, n: number): boolean {
  if (e.eaten < n) return false
  e.eaten -= n
  return true
}

/** Times the running speed. */
export function runBoost(eaten: number, perPortion: number): number {
  return 1 + eaten * perPortion
}
