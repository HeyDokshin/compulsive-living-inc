/** Tree life (pure): growth stages by days, a fruit a day up to three, daily wood limit. */

export interface TreeState {
  kind: string
  /** 0 sapling · 1 young · 2 grown */
  stage: number
  /** Fruit hanging now (0–3). */
  fruit: number
  /** The day the next fruit grows (only ever moves on, so no day pays twice). */
  fruitDay: number
  /** Day of the next growth stage. */
  growDay: number
  /** Wood taken today, and which day that counter belongs to. */
  wood: number
  woodDay: number
  /** Blows towards felling it, today (same day as the wood). */
  cuts?: number
  /** The last day someone shook it for a stick. */
  stickDay?: number
  /** Grew here by itself on an islet: gives wood, but isn't felled (its fruit would be gone for good). */
  native?: boolean
  /** Of old age: bigger than any other, and never felled. */
  old?: boolean
}

export interface GrowthRules {
  /** Days per stage (sapling → young → grown). */
  daysPerStage: number
  /** Days a tree takes to grow one more fruit. */
  fruitDays: number
  /** As many as it holds. */
  fruitMax: number
  woodPerDay: number
}

export const DEFAULT_RULES: GrowthRules = { daysPerStage: 2, fruitDays: 1, fruitMax: 3, woodPerDay: 3 }

/** `fruit`: how many hang on it already (a grown one that bears any). */
export function newTree(kind: string, today: number, stage: number, fruit = 0, rules = DEFAULT_RULES): TreeState {
  return {
    kind,
    stage,
    fruit: stage === 2 ? Math.min(rules.fruitMax, fruit) : 0,
    fruitDay: today + rules.fruitDays,
    growDay: today + rules.daysPerStage,
    wood: 0,
    woodDay: today,
  }
}

/** Advance a tree to `day`. Returns true if anything visible changed. */
export function liveDay(t: TreeState, day: number, bearsFruit: boolean, rules = DEFAULT_RULES): boolean {
  let changed = false
  if (t.stage < 2 && day >= t.growDay) {
    t.stage++
    t.growDay = day + rules.daysPerStage
    if (t.stage === 2) t.fruitDay = day + rules.fruitDays
    changed = true
  }
  // counted from the date, not from how many times we were told of a day
  if (t.stage === 2 && bearsFruit && day >= t.fruitDay) {
    const due = 1 + Math.floor((day - t.fruitDay) / rules.fruitDays)
    const had = t.fruit
    t.fruit = Math.max(had, Math.min(rules.fruitMax, had + due))
    t.fruitDay += due * rules.fruitDays
    if (t.fruit !== had) changed = true
  }
  // a new date only: going back to a day already lived doesn't grow the wood back
  if (day > t.woodDay) {
    t.wood = t.cuts = 0
    t.woodDay = day
  }
  return changed
}

/** Shake: returns how many fruit fall; the next one grows `fruitDays` later (back in time: no sooner than it would have). */
export function shake(t: TreeState, today: number, rules = DEFAULT_RULES): number {
  if (t.stage < 2 || t.fruit === 0) return 0
  const n = t.fruit
  t.fruit = 0
  t.fruitDay = Math.max(t.fruitDay, today + rules.fruitDays)
  return n
}

/** May a stick come down now? Once a day for a grown tree (going back in time: not again). */
export function stickDue(t: TreeState, today: number): boolean {
  if (t.stage < 2 || today <= (t.stickDay ?? -1)) return false
  t.stickDay = today
  return true
}

/** Chop: true if the tree gives wood now (limited per day). */
export function chop(t: TreeState, today: number, rules = DEFAULT_RULES): boolean {
  if (t.stage < 2) return false
  if (today > t.woodDay) {
    t.wood = t.cuts = 0
    t.woodDay = today
  }
  if (t.wood >= rules.woodPerDay) return false
  t.wood++
  return true
}

/** A blow of someone strong enough to fell it: true on the one it falls at (`blows` in a day). */
export function cut(t: TreeState, today: number, blows: number): boolean {
  if (t.stage < 2) return false
  if (today > t.woodDay) {
    t.wood = t.cuts = 0
    t.woodDay = today
  }
  t.cuts = (t.cuts ?? 0) + 1
  return t.cuts >= blows
}
