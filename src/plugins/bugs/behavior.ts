/**
 * Bug movement, silhouette scaling, posture animation, and speed-sensitive scare helpers (HEY-118 / HEY-97 / HEY-98).
 * Pure, allocation-free helpers reused by `src/plugins/bugs/index.ts`.
 */

export const wrapBugAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

/** Smoothly rotate `current` heading toward `target` without snapping. */
export function smoothBugHeading(current: number, target: number, turnRate: number, dt: number): number {
  const delta = wrapBugAngle(target - current)
  const step = Math.max(-turnRate * dt, Math.min(turnRate * dt, delta))
  return wrapBugAngle(current + step)
}

/**
 * Species-aware visual scale multiplier from `species.size` (1..6) so silhouettes remain
 * distinguishable at gameplay camera distance without becoming oversized.
 */
export function bugScaleForSpecies(baseScale: number, speciesSize: number): number {
  const clamped = Math.max(1, Math.min(6, speciesSize))
  const factor = 0.86 + ((clamped - 1) / 5) * 0.32
  return baseScale * factor
}

export type BugFleeMode = 'takeoff' | 'dart' | 'skitter' | 'hide'

/** Habitat-appropriate flee reaction so insects don't share one generic escape animation. */
export function bugFleeModeForPlace(place: string, canFly: boolean): BugFleeMode {
  if (place === 'rocks') return 'hide'
  if (place === 'water') return 'dart'
  if (canFly || place === 'air' || place === 'flowers' || place === 'trees') return 'takeoff'
  return 'skitter'
}

export interface BugPosture {
  pitch: number
  roll: number
  bobY: number
  wingAmp: number
}

/**
 * Compute smooth body pitch, roll, bob, and wing-beat amplitude for idle, crawl, flight, and flee states.
 * Writes into `out` (reused every frame by the plugin) and returns it.
 */
export function computeBugPosture(
  place: string,
  flying: boolean,
  fleeing: number,
  flap: 'flutter' | 'buzz',
  t: number,
  out: BugPosture = { pitch: 0, roll: 0, bobY: 0, wingAmp: 0 },
): BugPosture {
  const buzz = flap === 'buzz'
  if (fleeing > 0) {
    out.pitch = flying ? -0.32 : -0.1
    out.roll = Math.sin(t * 16) * (flying ? 0.24 : 0.08)
    out.bobY = flying ? Math.sin(t * 14) * 0.04 : 0
    out.wingAmp = flying ? (buzz ? 0.45 + 0.4 * Math.sin(t * 85) : 0.2 + 0.9 * Math.abs(Math.sin(t * 18))) : 0
  } else if (flying) {
    out.pitch = -0.14 + Math.sin(t * 4.2) * 0.06
    out.roll = Math.sin(t * 3.1) * 0.14
    out.bobY = Math.sin(t * 5.2) * 0.035
    out.wingAmp = buzz ? 0.35 + 0.35 * Math.sin(t * 70) : 0.15 + 0.85 * Math.abs(Math.sin(t * 13))
  } else if (place === 'trees') {
    out.pitch = 0
    out.roll = 0
    out.bobY = Math.sin(t * 0.9) * 0.02
    out.wingAmp = buzz ? 0 : 0.25 + 0.2 * Math.sin(t * 1.4)
  } else {
    out.pitch = Math.sin(t * 6.5) * 0.04
    out.roll = Math.sin(t * 5.0) * 0.05
    out.bobY = 0
    out.wingAmp = buzz ? 0 : 0.35 + 0.3 * Math.sin(t * 1.7)
  }
  return out
}

/**
 * Smoothly glide a flower bug back to its landing perch instead of teleporting on rest.
 * Returns `true` once settled within threshold.
 */
export function stepSmoothLanding(pos: { x: number; y: number; z: number }, home: { x: number; y: number; z: number }, speed: number, dt: number): boolean {
  const dx = home.x - pos.x
  const dy = home.y - pos.y
  const dz = home.z - pos.z
  const dist = Math.hypot(dx, dy, dz)
  if (dist <= 0.03) {
    pos.x = home.x
    pos.y = home.y
    pos.z = home.z
    return true
  }
  const step = Math.min(dist, speed * dt)
  pos.x += (dx / dist) * step
  pos.y += (dy / dist) * step
  pos.z += (dz / dist) * step
  return dist - step <= 0.03
}

/**
 * Speed-sensitive proximity scare check for bugs with configurable radius and cooldown hysteresis.
 */
export function shouldScareBug(
  bugX: number,
  bugZ: number,
  playerX: number,
  playerZ: number,
  gait: string | undefined,
  opts: { runRadius: number; walkRadius: number },
  cooldownRemaining: number,
): boolean {
  if (cooldownRemaining > 0) return false
  const radius = gait === 'run' ? opts.runRadius : gait === 'walk' ? opts.walkRadius : 0
  if (radius <= 0) return false
  return Math.hypot(bugX - playerX, bugZ - playerZ) <= radius
}
