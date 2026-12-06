/**
 * Pure critically-damped spring-damper solver for secondary character motion (F16):
 * tails swishing on turns, scarves and bags bouncing with stride inertia.
 * Zero three.js imports so it stays trivially testable in Vitest.
 */

export interface SpringState {
  x: number
  v: number
}

/** Shortest signed angular difference from `prev` to `next` in [-PI, PI]. */
export function angleDelta(prev: number, next: number): number {
  let d = (next - prev) % (Math.PI * 2)
  if (d > Math.PI) d -= Math.PI * 2
  if (d < -Math.PI) d += Math.PI * 2
  return d
}

/**
 * Advance a 1D spring-damper toward `target` over `dt` seconds.
 * Clamps `dt` to 0.05s and position to `[-limit, limit]` so tab-switches stay rock-solid.
 */
export function stepSpring(state: SpringState, target: number, stiffness: number, damping: number, dt: number, limit = 0.85): number {
  const h = Math.min(0.05, Math.max(0, dt))
  if (h === 0) return state.x
  const a = (target - state.x) * stiffness - state.v * damping
  state.v += a * h
  state.x += state.v * h
  if (state.x > limit) {
    state.x = limit
    if (state.v > 0) state.v = 0
  } else if (state.x < -limit) {
    state.x = -limit
    if (state.v < 0) state.v = 0
  }
  return state.x
}
