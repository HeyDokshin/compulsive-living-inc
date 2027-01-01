/** Where the player stands for a talk: worked out at once, so that the shot is of where they will be (pure: tested without three.js). */
import { standOff } from './shot'

type Spot = { x: number; y: number; z: number }
/** Moves a body by so much as far as it can go (`api.walk.walker`). */
type Walker = { move(body: Spot, dx: number, dz: number): unknown }

/** The way is tried in such steps (blocks), so many at the most; one that brings them no nearer than by this share of it is the last. */
const STRIDE = 0.05
const MOST = 160
const GAINS = 0.3
const SIDES = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const

/**
 * From where `out` stands up to `want` from `to` (or back), as far as the way is clear; then `elbow` off the counters there
 * (`solid`), or the edge of one hides the face of whoever leans on it. No `solid`: wherever they come to.
 */
export function stance(
  out: Spot,
  to: Readonly<Spot>,
  walker: Walker,
  want: number,
  elbow: number,
  solid: ((x: number, y: number, z: number) => boolean) | null,
): void {
  let dist = Math.hypot(to.x - out.x, to.z - out.z)
  for (let i = 0; i < MOST && dist > 0.01; i++) {
    const step = standOff(dist, want, STRIDE, 1)
    if (!step) break
    walker.move(out, ((to.x - out.x) / dist) * step, ((to.z - out.z) / dist) * step)
    const now = Math.hypot(to.x - out.x, to.z - out.z)
    const gained = Math.abs(dist - want) - Math.abs(now - want)
    dist = now
    if (gained <= Math.abs(step) * GAINS) break
  }
  if (!solid) return
  for (const [dx, dz] of SIDES) {
    const x = Math.floor(out.x + dx * elbow)
    const z = Math.floor(out.z + dz * elbow)
    if (!solid(x, Math.floor(out.y), z)) continue
    // (from the near side of its cell)
    const back = dx ? elbow - ((dx > 0 ? x : x + 1) - out.x) * dx : elbow - ((dz > 0 ? z : z + 1) - out.z) * dz
    walker.move(out, -dx * back, -dz * back)
  }
}
