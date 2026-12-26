/** Making things out of what is in the pockets: how many at once, and what to show first (pure, tested in tests/shared/making.test.ts). */

/** As many times as `can` allows, `most` at the most. */
export function timesOver(can: (times: number) => boolean, most: number): number {
  let n = 0
  while (n < most && can(n + 1)) n++
  return n
}

/** Those for which there is everything first, otherwise in the order they came. */
export const readyFirst = <T>(all: readonly T[], ready: (x: T) => boolean): T[] => [...all.filter(ready), ...all.filter((x) => !ready(x))]
