/** How lit a villager's windows are, as a share of the hour's light: lit while they are in and awake, a night-light while they sleep, dark while they are out. */
export interface WindowRules {
  away: number
  asleep: number
}

export function windowLight(b: { asleep: boolean; home?: boolean; up?: number }, rules: WindowRules): number {
  if (b.home || b.up) return 1
  return b.asleep ? rules.asleep : rules.away
}
