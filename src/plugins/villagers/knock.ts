/** What a knock at a neighbour's door brings (pure, tested in tests/plugins/villagers/tents.test.ts). */
export interface Knock {
  /** They are in, and awake. */
  home: boolean
  asleep: boolean
  /** Something is on their mind: they get up for a knock (a story to tell). */
  mayWake: boolean
}

export type KnockAnswer = 'enter' | 'wake' | 'asleep' | 'away'

export function knockAnswer(k: Knock): KnockAnswer {
  if (k.home) return 'enter'
  if (k.asleep) return k.mayWake ? 'wake' : 'asleep'
  return 'away'
}
