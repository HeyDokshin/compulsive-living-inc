/**
 * The kitchen's bookkeeping (pure, tested in tests/plugins/kitchen/kitchen.test.ts): which errands are open, what a
 * tasting takes from the pockets, what is left of a season's orders, which recipe is learned next.
 */
import { have, matches, type HasTag, type Ingredient, type Season } from '@sdk'

/** `gift`: taught by another plugin (a festival's guest) through `kitchen:book`. */
export type LearnWay = 'start' | 'errand' | 'villager' | 'explore' | 'gift'

export interface Want {
  item?: string
  tag?: string
  count: number
}

export interface KitchenState {
  known: string[]
  errands: string[]
  tastings: string[]
  /** Season order set → line index → how many were handed in. */
  orders: Record<string, number[]>
  cooked: number
}

export const freshKitchen = (): KitchenState => ({ known: [], errands: [], tastings: [], orders: {}, cooked: 0 })

export function loadKitchen(d: Partial<KitchenState> | undefined): KitchenState {
  return { ...freshKitchen(), ...d }
}

/** The first `open` errands not yet done, in order: a few at a time, never locked by a date. */
export function openErrands<T extends { id: string; order: number }>(all: readonly T[], done: readonly string[], open: number): T[] {
  return [...all]
    .sort((a, b) => a.order - b.order)
    .filter((e) => !done.includes(e.id))
    .slice(0, open)
}

/** The next recipe of a way that isn't known yet (in content order). */
export function nextToLearn<T extends { id: string; learn: LearnWay }>(all: readonly T[], known: readonly string[], way: LearnWay): T | null {
  return all.find((d) => d.learn === way && !known.includes(d.id)) ?? null
}

/** How many of a want the pockets hold. */
export const holds = (want: Want, pocket: ReadonlyMap<string, number>, hasTag: HasTag): number => have(want as Ingredient, pocket, hasTag)

/** What a want takes from the pockets (exact items first), or null when short. */
export function take(want: Want, pocket: ReadonlyMap<string, number>, hasTag: HasTag): Array<[string, number]> | null {
  let need = want.count
  const out: Array<[string, number]> = []
  for (const [id, c] of pocket) {
    if (!need) break
    if (!c || !matches(want as Ingredient, id, hasTag)) continue
    const n = Math.min(c, need)
    out.push([id, n])
    need -= n
  }
  return need > 0 ? null : out
}

/**
 * A tasting: `distinct` different items of a tag, one of each (the most plentiful first, so the
 * last of something is kept when there's a choice). Null when there aren't enough kinds.
 */
export function tastingPick(tag: string, distinct: number, pocket: ReadonlyMap<string, number>, hasTag: HasTag): string[] | null {
  const kinds = [...pocket].filter(([id, c]) => c > 0 && hasTag(id, tag)).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
  return kinds.length >= distinct ? kinds.slice(0, distinct).map(([id]) => id) : null
}

export interface OrderLine {
  item: string
  count: number
}

/** Left to hand in per line of a season's order set. */
export const orderLeft = (lines: readonly OrderLine[], got: readonly number[] | undefined): number[] =>
  lines.map((l, i) => Math.max(0, l.count - (got?.[i] ?? 0)))

export const orderDone = (lines: readonly OrderLine[], got: readonly number[] | undefined): boolean => orderLeft(lines, got).every((n) => n === 0)

/** Hand in what the pockets hold towards an order set; returns per line how many were taken. */
export function fillOrder(lines: readonly OrderLine[], got: number[], pocket: ReadonlyMap<string, number>): number[] {
  const left = orderLeft(lines, got)
  return lines.map((l, i) => {
    const n = Math.min(left[i]!, pocket.get(l.item) ?? 0)
    got[i] = (got[i] ?? 0) + n
    return n
  })
}

/** Is an order set open now? Only in its season — and once done it stays done. */
export const orderOpen = (season: Season, now: Season): boolean => season === now
