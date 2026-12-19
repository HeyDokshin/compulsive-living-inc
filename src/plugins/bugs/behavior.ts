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
  if (place === 'water' && !canFly) return 'dart'
  if (canFly || place === 'air' || place === 'flowers' || place === 'trees') return 'takeoff'
  return 'skitter'
}

/**
 * How a body plan moves (the `gaits` block of the bugs config holds one of these per gait): butterflies
 * flap slow and deep and bob, moths flutter faster, bees hang on a blur of wings, dragonflies hover and dart
 * on a fast shallow beat, beetles crawl in short runs with pauses, ants scurry, grasshoppers hop, pond skaters
 * glide, snails creep.
 */
export type BugGaitName = 'butterfly' | 'moth' | 'bee' | 'dragonfly' | 'beetle' | 'scurry' | 'hopper' | 'skater' | 'creeper'

export interface BugGait {
  /** Multiplier on the plugin's fly speed (fliers) or crawl speed (crawlers). */
  speed: number
  /** Seconds it stays put between moves: a hover in the air, a pause on the ground. */
  pauseMin: number
  pauseMax: number
  /** Wing beat in flight: speed (rad/s) and how far the wings swing (rad). */
  wingRate: number
  wingSwing: number
  /** How far the wings stand open at rest (rad). */
  wingRest: number
  /** Bobbing in flight: height (blocks) and speed (rad/s). */
  bob: number
  bobRate: number
  /** Body sway (rad): roll in flight, the rocking of a stride on the ground. */
  lean: number
  /** Height of a hop between two spots (blocks); 0 walks. */
  hop: number
}

/** The gait of a species: its own, or by what it has — clapping wings, buzzing wings, none. */
export function bugGaitFor(gait: BugGaitName | undefined, flap: 'flutter' | 'buzz', winged: boolean): BugGaitName {
  return gait ?? (!winged ? 'beetle' : flap === 'buzz' ? 'bee' : 'butterfly')
}

/** Seconds of the next pause, from a random number in [0, 1). */
export const bugPause = (g: BugGait, rand: number): number => g.pauseMin + rand * Math.max(0, g.pauseMax - g.pauseMin)

/**
 * Share of the full speed (0…1] on the way to a spot `left` blocks away, `since` seconds after setting off:
 * eases in over `ramp` seconds and out over the last `arrive` blocks, so a dart neither jerks off nor stops dead.
 */
export function easeBugSpeed(left: number, since: number, arrive: number, ramp: number, floor: number): number {
  const out = arrive > 0 ? Math.min(1, left / arrive) : 1
  const into = ramp > 0 ? Math.min(1, since / ramp) : 1
  return Math.max(floor, Math.min(out, into))
}

/** Height above the ground part-way through a hop of `total` blocks with `left` still to go: an arc, 0 at both ends. */
export function bugHopHeight(left: number, total: number, hop: number): number {
  if (hop <= 0 || total <= 1e-3) return 0
  const k = Math.max(0, Math.min(1, 1 - left / total))
  return hop * 4 * k * (1 - k)
}

export interface BugPosture {
  pitch: number
  roll: number
  bobY: number
  wingAmp: number
}

/** How much faster the wings beat and the body shakes on the run. */
const FLEE_RATE = 1.35
/** Stride rocking of a crawler (rad/s) and the share of its sway that goes into pitch. */
const STRIDE_RATE = 11
const STRIDE_PITCH = 0.8

/**
 * Compute smooth body pitch, roll, bob, and wing-beat amplitude for idle, crawl, flight, and flee states.
 * `moving`: on its way somewhere (a crawler rocks only while it walks, a flier leans into a dart).
 * Writes into `out` (reused every frame by the plugin) and returns it.
 */
export function computeBugPosture(
  place: string,
  flying: boolean,
  fleeing: number,
  flap: 'flutter' | 'buzz',
  gait: BugGait,
  moving: boolean,
  t: number,
  out: BugPosture = { pitch: 0, roll: 0, bobY: 0, wingAmp: 0 },
): BugPosture {
  const buzz = flap === 'buzz'
  if (flying) {
    const rate = gait.wingRate * (fleeing > 0 ? FLEE_RATE : 1)
    // clapping wings open from nearly shut; buzzing wings blur about a half-open middle
    out.wingAmp = buzz ? gait.wingSwing * (1 + Math.sin(t * rate)) : gait.wingRest * 0.5 + gait.wingSwing * Math.abs(Math.sin(t * rate))
    const lean = gait.lean * (fleeing > 0 ? 2 : moving ? 1 : 0.4)
    out.pitch = -lean + Math.sin(t * gait.bobRate * 0.8) * gait.lean * 0.4
    out.roll = Math.sin(t * gait.bobRate * 0.6) * lean
    // a second, slower wave keeps a butterfly's bobbing from looking like a metronome
    out.bobY = Math.sin(t * gait.bobRate) * gait.bob + (buzz ? 0 : Math.sin(t * gait.bobRate * 0.37 + 1.3) * gait.bob * 0.6)
  } else if (fleeing > 0) {
    out.pitch = -gait.lean
    out.roll = Math.sin(t * STRIDE_RATE * FLEE_RATE) * gait.lean * 1.5
    out.bobY = 0
    out.wingAmp = 0
  } else {
    const stride = moving ? Math.sin(t * STRIDE_RATE) * gait.lean : 0
    out.pitch = place === 'trees' ? 0 : stride * STRIDE_PITCH
    out.roll = place === 'trees' ? 0 : moving ? Math.cos(t * STRIDE_RATE) * gait.lean : 0
    out.bobY = 0
    // perched: clapping wings breathe slowly open and shut, buzzing wings fold
    out.wingAmp = buzz ? 0 : gait.wingRest * (1 + 0.6 * Math.sin(t * 1.5))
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
