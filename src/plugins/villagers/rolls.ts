/**
 * The day's lucky rolls of a conversation (pure, tested in tests/plugins/villagers/villager-rolls.test.ts): a neighbour may
 * give a thing, and — rolled apart from that — tell a recipe. A roll belongs to the island, the neighbour
 * and the date, so talking again, loading the island or coming back to a date never rolls anew; what was
 * given is kept apart (`time.claim`), so it is given once.
 */
import { hash01 } from '@sdk'

export interface Rolls {
  item: boolean
  recipe: boolean
}

/** What the day's first talk with them brings. `chance` — of each roll, on its own. */
export function rollsFor(seed: number, day: number, villager: string, chance: { item: number; recipe: number }): Rolls {
  return {
    item: hash01(seed, day, `${villager}/gift`, 0) < chance.item,
    recipe: hash01(seed, day, `${villager}/recipe`, 1) < chance.recipe,
  }
}

/** Which of a pool the day's gift is: the same one however often it is asked. */
export function giftOf<T>(pool: readonly T[], seed: number, day: number, villager: string): T | undefined {
  return pool[Math.floor(hash01(seed, day, `${villager}/which`, 2) * pool.length)]
}
