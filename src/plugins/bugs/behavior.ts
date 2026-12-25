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
  /** Share of the time clapping wings are held open in a glide (0…1). */
  glide: number
  /** How far it turns to look about while it stays put (rad): on the ground, or hovering. */
  look: number
  /** How much it rises and sinks with its breath at rest (share of its height). */
  breath: number
  /** How much a creeper stretches out and draws up as it goes (share of its length). */
  stretch: number
  /** How far it noses up leaving the ground in a hop, and down coming in (rad). */
  hopPitch: number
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
  /** A turn on the spot, on top of the heading (rad). */
  yaw: number
  /** Height and length as shares of its own (1 = as modelled). */
  squash: number
  stretch: number
}

/** How much faster the wings beat and the body shakes on the run. */
export const FLEE_RATE = 1.35
/** Stride rocking of a crawler (rad/s) and the share of its sway that goes into pitch. */
const STRIDE_RATE = 11
const STRIDE_PITCH = 0.8
/** Share of a clapping beat the wings take to open (the downstroke): the rest of it they shut, slower. */
const DOWNSTROKE = 0.38
/** A glide comes round this often (rad/s), holds the wings this far open (share of the swing) and eases in over this much of its wave. */
const GLIDE_RATE = 1.7
const GLIDE_OPEN = 0.8
const GLIDE_EASE = 0.15
/** Looking about (rad/s), and how sharply it turns between holding one side and the other. */
const LOOK_RATE = 0.9
const LOOK_SNAP = 2.5
/** Breath and a creeper's stretch (rad/s); how much thinner a creeper gets as it lengthens. */
const BREATH_RATE = 2.2
const STRETCH_RATE = 5
const STRETCH_THIN = 0.5

/** 0…1 through a clapping beat at phase `p` (0…1): quick to open, slow to shut. */
function clap(p: number): number {
  return p < DOWNSTROKE ? 0.5 - 0.5 * Math.cos((Math.PI * p) / DOWNSTROKE) : 0.5 + 0.5 * Math.cos((Math.PI * (p - DOWNSTROKE)) / (1 - DOWNSTROKE))
}

/** A look about: holds to one side, turns, holds to the other (−1…1). */
const lookAbout = (t: number): number => Math.tanh(LOOK_SNAP * Math.sin(t * LOOK_RATE)) / Math.tanh(LOOK_SNAP)

/**
 * Compute smooth body pitch, roll, bob, and wing-beat amplitude for idle, crawl, flight, and flee states.
 * `moving`: on its way somewhere (a crawler rocks only while it walks, a flier leans into a dart).
 * `hopAt`: how far through a hop it is (0…1), or negative when it is not hopping.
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
  out: BugPosture = { pitch: 0, roll: 0, bobY: 0, wingAmp: 0, yaw: 0, squash: 1, stretch: 1 },
  hopAt = -1,
  /** How far through its wing beats it is (rad), where that was counted as it went: a change of pace then breaks no beat. */
  beatAt = t * gait.wingRate * (fleeing > 0 ? FLEE_RATE : 1),
): BugPosture {
  const buzz = flap === 'buzz'
  out.yaw = 0
  out.squash = 1
  out.stretch = 1
  if (flying) {
    // clapping wings open from nearly shut; buzzing wings blur about a half-open middle
    if (buzz) out.wingAmp = gait.wingSwing * (1 + Math.sin(beatAt))
    else {
      const beat = beatAt / Math.PI
      // now and then a glide: the wings stop where they are widest for a moment
      const held = fleeing > 0 || gait.glide <= 0 ? 0 : Math.max(0, Math.min(1, (Math.sin(t * GLIDE_RATE) - Math.cos(Math.PI * gait.glide)) / GLIDE_EASE))
      const open = clap(beat - Math.floor(beat))
      out.wingAmp = gait.wingRest * 0.5 + gait.wingSwing * (open + (GLIDE_OPEN - open) * held)
    }
    // hovering, it turns on the spot to look about
    if (!moving && fleeing <= 0) out.yaw = gait.look * lookAbout(t)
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
    // in a hop: nose up off the ground, level at the top, nose down coming in
    const arc = moving && hopAt >= 0 ? gait.hopPitch * (1 - 2 * hopAt) : 0
    out.pitch = place === 'trees' ? 0 : stride * STRIDE_PITCH + arc
    if (moving) {
      const reach = gait.stretch * Math.sin(t * STRETCH_RATE)
      out.stretch = 1 + reach
      out.squash = 1 - reach * STRETCH_THIN
    } else {
      out.yaw = gait.look * lookAbout(t)
      out.squash = 1 + gait.breath * Math.sin(t * BREATH_RATE)
    }
    out.roll = place === 'trees' ? 0 : moving ? Math.cos(t * STRIDE_RATE) * gait.lean : 0
    out.bobY = 0
    // perched: clapping wings breathe slowly open and shut, buzzing wings fold
    out.wingAmp = buzz ? 0 : gait.wingRest * (1 + 0.6 * Math.sin(t * 1.5))
  }
  return out
}

/** A flier slows down over this much of the way onto its perch (blocks). */
const LAND_OVER = 0.4

export const newPosture = (): BugPosture => ({ pitch: 0, roll: 0, bobY: 0, wingAmp: 0, yaw: 0, squash: 1, stretch: 1 })

/** `a` with this share `k` of `b` in it (0: `a` as it is), written into `a`: sitting down and taking off are not a cut. */
export function mixPosture(a: BugPosture, b: BugPosture, k: number): BugPosture {
  a.pitch += (b.pitch - a.pitch) * k
  a.roll += (b.roll - a.roll) * k
  a.bobY += (b.bobY - a.bobY) * k
  a.wingAmp += (b.wingAmp - a.wingAmp) * k
  a.yaw += (b.yaw - a.yaw) * k
  a.squash += (b.squash - a.squash) * k
  a.stretch += (b.stretch - a.stretch) * k
  return a
}

/** The body as it is held (`now`) on its way to `to`: it turns and leans over, the wings and the bobbing keep their own beat. */
export function followPosture(now: BugPosture, to: BugPosture, share: number): BugPosture {
  const { wingAmp, bobY } = to
  mixPosture(now, to, share)
  now.wingAmp = wingAmp
  now.bobY = bobY
  return now
}

export interface BugTakeoff {
  /** Share of the full speed (0…1), of its size, and of its height it is squashed to before the jump. */
  speed: number
  size: number
  squash: number
}

/** `since` seconds after a fright that lasts `lasts`: it crouches for `crouch` seconds, springs off, and is gone (small) only at the end. */
export function bugTakeoff(since: number, crouch: number, ramp: number, lasts: number, out: BugTakeoff): BugTakeoff {
  const off = Math.max(0, since - crouch)
  const go = ramp > 0 ? Math.min(1, off / ramp) : 1
  out.speed = go * go * (3 - 2 * go)
  out.squash = since < crouch ? 1 - 0.3 * Math.sin((Math.PI / 2) * (since / crouch)) : 1 + 0.25 * Math.exp(-off * 14) - 0.55 * Math.exp(-off * 30)
  const end = Math.max(0, Math.min(1, (lasts - since) / (lasts * 0.3)))
  out.size = end * end * (3 - 2 * end)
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
  // softly onto the perch: slower the nearer
  const step = Math.min(dist, speed * Math.min(1, Math.max(0.15, dist / LAND_OVER)) * dt)
  pos.x += (dx / dist) * step
  pos.y += (dy / dist) * step
  pos.z += (dz / dist) * step
  return dist - step <= 1e-4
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
