/**
 * How the lawn grows: grass pulled up comes back over the days (a sprout, short, thick, full), sooner
 * in spring and after rain, not at all in winter; and all of it stands taller and goes to seed with
 * the year. Pure: no three.js, tested in Vitest.
 */
import type { Season } from '@sdk'

export interface GrowthRules {
  /** How much of its full height pulled-up grass gains a day, by season. */
  perDay: Record<Season, number>
  /** How many times faster after a day of rain. */
  rain: number
}

/** Cells whose grass is short of its full height: how far it has come (0 = bare … 1). */
export type Growing = Map<number, number>

/** A day of growth. */
export function dayGrowth(rules: GrowthRules, season: Season, rained: boolean): number {
  return rules.perDay[season] * (rained ? rules.rain : 1)
}

/** Let the grass grow by that much; cells back at their full height are forgotten. */
export function grow(growing: Growing, by: number): void {
  if (by <= 0) return
  for (const [k, v] of growing) {
    const now = v + by
    if (now >= 1) growing.delete(k)
    else growing.set(k, now)
  }
}

/** How thick grass that far along stands (a share of its blades): sprouts first, few and far between. */
export const thickness = (v: number): number => (v <= 0 ? 0 : 0.25 + 0.75 * Math.min(1, v))

/** …and how tall (a share of its height). */
export const tallness = (v: number): number => (v <= 0 ? 0 : 0.3 + 0.7 * Math.min(1, v))

/** A value through the year, from its values in the middle of each month (`month` 0–11, `day` from 1). */
export function throughYear(months: readonly number[], month: number, day: number): number {
  const t = month + (day - 15) / 30
  const a = Math.floor(t)
  const at = (m: number) => months[((m % 12) + 12) % 12] ?? 0
  return at(a) + (at(a + 1) - at(a)) * (t - a)
}
