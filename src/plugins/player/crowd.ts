/**
 * Not walking through people (pure, tested in tests/plugins/player/crowd.test.ts): the player goes round whoever stands about. Nobody can
 * shut them in, though: leaning on someone for a while, they squeeze past, until the two are apart again.
 */
import type { People } from '@sdk'

/** Two who touch are this far apart at most (blocks). */
const TOUCHING = 0.06

export class Crowd {
  /** For how long one has been held off by someone. */
  private leaning = 0
  private through = false

  /** What was gathered into `people` counts this tick, unless one is squeezing past. `x`, `z`: the player. */
  settle(people: People, x: number, z: number, radius: number): void {
    if (!this.through) return
    for (let i = 0; i < people.count; i++) if (Math.hypot(x - people.x[i]!, z - people.z[i]!) < people.r[i]! + radius + TOUCHING) return people.clear()
    this.through = false
  }

  /** After the step: how fast one wanted to go and did (blocks/s), with how much patience (s). */
  walked(people: People, want: number, did: number, dt: number, patience: number): void {
    this.leaning = people.count > 0 && want > 0.3 && did < want * 0.25 ? this.leaning + dt : 0
    if (this.leaning < patience) return
    this.leaning = 0
    this.through = true
  }
}
