/** Bite timing for fishing (pure, tested in tests/plugins/collection/collection.test.ts). */

export interface BiteRules {
  minNibbles: number
  maxNibbles: number
  /** Seconds between nibbles (and before the bite). */
  gapMin: number
  gapMax: number
}

export interface BitePlan {
  /** Seconds (from when the fish reaches the bobber) of each small nibble. */
  nibbles: number[]
  /** Seconds of the real bite. */
  biteAt: number
}

export function planBite(rules: BiteRules, rand: () => number): BitePlan {
  const span = Math.max(0, rules.maxNibbles - rules.minNibbles)
  const n = rules.minNibbles + Math.min(span, Math.floor(rand() * (span + 1)))
  const gap = () => rules.gapMin + rand() * Math.max(0, rules.gapMax - rules.gapMin)
  const nibbles: number[] = []
  let t = gap()
  for (let i = 0; i < n; i++) {
    nibbles.push(t)
    t += gap()
  }
  return { nibbles, biteAt: t }
}

/** What reeling in does: the fish on the line is caught once it bites; one still nibbling is waited for; with none, the line comes in empty. */
export function reelDoes(fish: boolean, bit: boolean): 'catch' | 'wait' | 'in' {
  return !fish ? 'in' : bit ? 'catch' : 'wait'
}
