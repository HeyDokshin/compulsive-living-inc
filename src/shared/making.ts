/** How many times something can be made of what is in the pockets (pure, tested in tests/shared/making.test.ts). */
import { plan, type HasTag, type Ingredient } from '@sdk'

/** As many times as the pockets allow, `most` at the most. */
export function timesOver(ings: readonly Ingredient[], pocket: ReadonlyMap<string, number>, hasTag: HasTag, most: number): number {
  let n = 0
  while (n < most && plan(ings, pocket, hasTag, n + 1)) n++
  return n
}

/** Those for which there is everything first, otherwise in the order they came. */
export const readyFirst = <T>(all: readonly T[], ready: (x: T) => boolean): T[] => [...all.filter(ready), ...all.filter((x) => !ready(x))]
