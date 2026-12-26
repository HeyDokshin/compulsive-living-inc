/**
 * Not walking through people (pure, tested in tests/plugins/player/crowd.test.ts): the player goes round whoever stands about. Nobody can
 * shut them in, though: leaning on someone for a while, they squeeze past, until the two are apart again.
 */
import type { People } from '@sdk'

type Breadth = Readonly<{ side: number; front: number }>

/** How far a body reaches that way (dx, dz): to its side farther than to the front. */
function reaches(w: Breadth, turn: number, dx: number, dz: number, d: number): number {
  const ahead = d > 1e-6 ? (dx * Math.sin(turn) + dz * Math.cos(turn)) / d : 1
  return w.side + (w.front - w.side) * ahead * ahead
}

/**
 * The room to leave round someone (their radius for `People`) whose middle is (dx, dz) away, as both stand: shoulder to
 * shoulder more than face to face. `radius`: what the player counts as elsewhere; `least`: whatever they look like. Those
 * who are closer already (one of them turned) are not pushed apart for it, only kept from coming closer.
 */
export function roomFor(
  dx: number,
  dz: number,
  turn: number,
  wide: Breadth | null | undefined,
  ownTurn: number,
  own: Breadth | null,
  radius: number,
  least: number,
): number {
  const d = Math.hypot(dx, dz)
  const other = wide ? reaches(wide, turn, dx, dz, d) : least
  const more = own ? Math.max(0, reaches(own, ownTurn, dx, dz, d) - radius) : 0
  return Math.max(least, Math.min(other + more, d - radius))
}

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
