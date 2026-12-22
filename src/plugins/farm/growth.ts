/**
 * How a crop grows (pure, tested in tests/plugins/farm/farm.test.ts). A crop goes seed → sprout → young → ripe
 * (or through as many stages as its `stageDays` name); each step takes `stageDays[i]` good days. A good day is one in the crop's seasons after which it
 * had water (watered or rained on) within its `thirst` (days it does without). Out of season or dry
 * it simply waits: nothing withers, a missed day never costs the harvest.
 */
import type { Season } from '@sdk'

export interface CropRule {
  seasons: Season[]
  /** Good days from each stage to the next: three numbers for seed → sprout → young → ripe; more or fewer for a crop of its own pace. */
  stageDays: number[]
  /** Days it keeps growing after the last water (0: needs water every day). */
  thirst: number
  /** After a harvest it grows back from this stage (none: the plant is gone). */
  regrow?: number
}

export interface Plot {
  /** 0 seed, 1 sprout, 2 young, 3 ripe (ripe is the stage after the crop's last `stageDays`). */
  stage: number
  /** Good days gathered towards the next stage. */
  days: number
  /** Greenhouse beds permit growth in every season. */
  sheltered?: boolean
  /** Day index it was last watered (−1: never). */
  watered: number
  /** The last day that counted: the calendar going back and forth doesn't make it count again. */
  grown?: number
}

/** The stage at which the crop is ripe: one for each of its `stageDays`. */
export const ripeStage = (rule: Pick<CropRule, 'stageDays'>): number => rule.stageDays.length
export const isRipe = (rule: Pick<CropRule, 'stageDays'>, plot: Pick<Plot, 'stage'>): boolean => plot.stage >= ripeStage(rule)

export const inSeason = (rule: CropRule, season: Season): boolean => rule.seasons.includes(season)

/** Had it water recently enough to grow on `day`? */
export function moist(rule: CropRule, plot: Plot, day: number, rainedOn: (day: number) => boolean): boolean {
  for (let d = day; d >= day - rule.thirst; d--) if (plot.watered === d || (!plot.sheltered && rainedOn(d))) return true
  return false
}

/** Was `day` good for growing by the usual rule: in season (or under glass) and with water? */
export const goodDay = (rule: CropRule, plot: Plot, day: number, season: Season, rainedOn: (day: number) => boolean): boolean =>
  (!!plot.sheltered || inSeason(rule, season)) && moist(rule, plot, day, rainedOn)

/**
 * One morning: did yesterday count? `day` is yesterday's index, `season` its season. `judge` may overrule
 * the usual rule (a crop that grows by a rule of its own). Returns true when the plot changed (a good day
 * was counted).
 */
export function growDay(
  rule: CropRule,
  plot: Plot,
  day: number,
  season: Season,
  rainedOn: (day: number) => boolean,
  judge: (good: boolean) => boolean = (good) => good,
): boolean {
  if (isRipe(rule, plot) || !judge(goodDay(rule, plot, day, season, rainedOn))) return false
  if (plot.grown !== undefined && day <= plot.grown) return false
  plot.grown = day
  plot.days++
  if (plot.days >= (rule.stageDays[plot.stage] ?? 1)) {
    plot.stage++
    plot.days = 0
  }
  return true
}

/** Good days left until ripe. */
export function daysToRipe(rule: CropRule, plot: Plot): number {
  let left = -plot.days
  for (let s = plot.stage; s < ripeStage(rule); s++) left += rule.stageDays[s] ?? 1
  return Math.max(0, left)
}

/** After picking a ripe crop: the plot to keep (grows back) or null (dug out). */
export function afterHarvest(rule: CropRule, plot: Plot): Plot | null {
  if (rule.regrow === undefined) return null
  return { ...plot, stage: Math.min(ripeStage(rule) - 1, Math.max(0, rule.regrow)), days: 0 }
}

/** How many a harvest gives: deterministic for a place and day (no lucky rolls). */
export function harvestYield(range: [number, number], x: number, z: number, day: number): number {
  const [lo, hi] = range
  if (hi <= lo) return lo
  let h = (Math.imul(x, 73856093) ^ Math.imul(z, 19349663) ^ Math.imul(day, 83492791)) >>> 0
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0
  return lo + (h % (hi - lo + 1))
}
