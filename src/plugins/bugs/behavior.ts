/** How insects go: turning, speeding up and stopping, hops, strokes, flight, wing beats, what frightens them (pure, no allocation). */
import type { Config } from './config'

export type BugGaitName = keyof Config['gaits']
/**
 * How a body plan moves (the `gaits` block of the bugs config holds one of these per gait): butterflies
 * flap slow and deep and bob, moths flutter faster, bees hang on a blur of wings, dragonflies hover and dart
 * on a fast shallow beat, beetles walk in short runs with pauses, ants scurry, grasshoppers hop, pond skaters
 * row, snails creep.
 */
export type BugGait = Config['gaits'][BugGaitName]

export const wrapBugAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))
const clamp = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x))
const smooth = (x: number) => {
  const t = clamp(x, 0, 1)
  return t * t * (3 - 2 * t)
}

/** How soon a turn slows as it comes round (1/s). */
const TURN_EASE = 7
/** Turn from `current` towards `target` by no more than `turnRate`, gently at the end. */
export function smoothBugHeading(current: number, target: number, turnRate: number, dt: number): number {
  const off = wrapBugAngle(target - current)
  return wrapBugAngle(current + clamp(off * Math.min(1, TURN_EASE * dt), -turnRate * dt, turnRate * dt))
}

/**
 * Species-aware visual scale multiplier from `species.size` (1..6) so silhouettes remain
 * distinguishable at gameplay camera distance without becoming oversized.
 */
export function bugScaleForSpecies(baseScale: number, speciesSize: number): number {
  return baseScale * (0.86 + ((clamp(speciesSize, 1, 6) - 1) / 5) * 0.32)
}

/** What it does when frightened: flies off, hops away, runs, rows off over the water, rolls up (or draws into its shell). */
export type BugFleeMode = 'fly' | 'hop' | 'run' | 'row' | 'curl'

/** By what it can do: only what has wings flies. */
export function bugFleeMode(can: { winged: boolean; curls: boolean; hops: boolean; rows: boolean }): BugFleeMode {
  if (can.curls) return 'curl'
  if (can.rows) return 'row'
  if (can.hops) return 'hop'
  return can.winged ? 'fly' : 'run'
}

/** The gait of a species: its own, or by what it has — clapping wings, buzzing wings, none. */
export function bugGaitFor(gait: BugGaitName | undefined, flap: 'flutter' | 'buzz', winged: boolean): BugGaitName {
  return gait ?? (!winged ? 'beetle' : flap === 'buzz' ? 'bee' : 'butterfly')
}

/** Seconds of the next pause, from a random number in [0, 1). */
export const bugPause = (g: Pick<BugGait, 'pauseMin' | 'pauseMax'>, rand: number): number => g.pauseMin + rand * Math.max(0, g.pauseMax - g.pauseMin)

/**
 * Share of the full speed (0…1] on the way to a spot `left` blocks away, `since` seconds after setting off:
 * eases in over `ramp` seconds and out over the last `arrive` blocks, so a dart neither jerks off nor stops dead.
 */
export function easeBugSpeed(left: number, since: number, arrive: number, ramp: number, floor: number): number {
  const out = arrive > 0 ? Math.min(1, left / arrive) : 1
  const into = ramp > 0 ? Math.min(1, since / ramp) : 1
  return Math.max(floor, Math.min(out, into))
}

/** Something that walks: where it is on its surface, where it looks, how fast it goes that way. */
export interface Walker {
  a: number
  b: number
  heading: number
  v: number
}

/** It comes to a stop over the last of its way: so much of it (blocks), never slower than this share. */
const STOP_OVER = 0.08
const CREEP = 0.18
/**
 * A step of the way to (a, b): it goes only where it looks — turns first, on the spot if it has to, and picks up and
 * loses speed over `ramp` seconds. `backs`: tail first. Returns how far it still has to go.
 */
export function walkTo(w: Walker, a: number, b: number, full: number, turn: number, stop: number, ramp: number, dt: number, backs = false): number {
  const left = Math.hypot(a - w.a, b - w.b)
  const way = backs ? Math.atan2(w.a - a, w.b - b) : Math.atan2(a - w.a, b - w.b)
  if (left > 1e-4) w.heading = smoothBugHeading(w.heading, way, turn, dt)
  const off = Math.abs(wrapBugAngle(way - w.heading)) / stop
  const ahead = off >= 1 ? 0 : 1 - off * off
  coast(w, full * ahead * clamp(left / STOP_OVER, CREEP, 1), full, ramp, dt, left, backs)
  return Math.hypot(a - w.a, b - w.b)
}

/** Go on (or `backs`) at a speed that nears `to`; at 0 it stops. */
export function coast(w: Walker, to: number, full: number, ramp: number, dt: number, most = Infinity, backs = false): void {
  const by = ramp > 0 ? (full / ramp) * dt : Infinity
  w.v += clamp(to - w.v, -by, by)
  const step = Math.min(w.v * dt, most) * (backs ? -1 : 1)
  w.a += Math.sin(w.heading) * step
  w.b += Math.cos(w.heading) * step
}

/** How high it is at `k` (0…1) of a hop, in shares of the hop's height: an arc, 0 at both ends. */
export const hopArc = (k: number): number => 4 * clamp(k, 0, 1) * (1 - clamp(k, 0, 1))
/** How much it is off its feet at `k` of a hop (0…1): at once on leaving, its legs out again before it lands. */
export const hopAir = (k: number): number => Math.min(smooth(k / 0.12), smooth((1 - k) / 0.2))

/** Something that flies: where it is and how fast it goes there. */
export interface Flier {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  heading: number
  /** How hard it turns (rad/s): it leans into that. */
  turning: number
}

/** How soon a flier takes to a new course (1/s), and how fast it comes about (rad/s). */
const AGILE = 4.5
const COMES_ABOUT = 6.5
/** Straying: two slow waves to either side, never the same twice (rad/s). */
const STRAY = [2.3, 3.7, 1.6] as const
/**
 * A step of the flight to (x, y, z) at `speed`, straying to the sides by `wander` of it — a butterfly never flies
 * straight. Returns how far it still has to go over the ground.
 */
export function flyTo(f: Flier, x: number, y: number, z: number, speed: number, wander: number, t: number, dt: number): number {
  const dx = x - f.x
  const dz = z - f.z
  const left = Math.hypot(dx, dz)
  const n = left > 1e-4 ? 1 / left : 0
  const aside = wander * speed * (0.65 * Math.sin(t * STRAY[0]) + 0.5 * Math.sin(t * STRAY[1] + 1.1)) * Math.min(1, left * 2)
  const k = 1 - Math.exp(-AGILE * dt)
  f.vx += (dx * n * speed + dz * n * aside - f.vx) * k
  f.vz += (dz * n * speed - dx * n * aside - f.vz) * k
  const up = clamp((y - f.y) * 2.2, -speed, speed) + wander * speed * 0.35 * Math.sin(t * STRAY[2] + 0.4)
  f.vy += (up - f.vy) * k
  f.x += f.vx * dt
  f.y += f.vy * dt
  f.z += f.vz * dt
  comeAbout(f, dt)
  return Math.hypot(x - f.x, z - f.z)
}

/** It looks where it goes, where it goes at all. */
export function comeAbout(f: Flier, dt: number): void {
  const fast = Math.hypot(f.vx, f.vz)
  const was = f.heading
  if (fast > 0.05) f.heading = smoothBugHeading(f.heading, Math.atan2(f.vx, f.vz), COMES_ABOUT * Math.min(1, fast * 3), dt)
  const rate = dt > 0 ? wrapBugAngle(f.heading - was) / dt : 0
  f.turning += (rate - f.turning) * Math.min(1, dt * 8)
}

/** It hangs in the air where it is, all but still. */
export function hover(f: Flier, y: number, dt: number): void {
  const k = 1 - Math.exp(-AGILE * dt)
  f.vx -= f.vx * k
  f.vz -= f.vz * k
  f.vy += (clamp((y - f.y) * 2.2, -1, 1) - f.vy) * k
  f.x += f.vx * dt
  f.y += f.vy * dt
  f.z += f.vz * dt
  f.turning -= f.turning * Math.min(1, dt * 8)
}

/** Share of a clapping beat the wings take to open (the downstroke): the rest of it they shut, slower. */
const DOWNSTROKE = 0.38
/** A glide comes round this often (rad/s), holds the wings this far open (share of the swing) and eases in over this much of its wave. */
const GLIDE_RATE = 1.7
const GLIDE_OPEN = 0.8
const GLIDE_EASE = 0.15
/** At rest clapping wings breathe (rad/s), and now and then close over the back (this far up, rad) for a while. */
const WING_BREATH = 1.5
const SHUT = 1.38
const SHUT_RATE = 0.42

/** 0…1 through a clapping beat at phase `p` (0…1): quick to open, slow to shut. */
function clap(p: number): number {
  return p < DOWNSTROKE ? 0.5 - 0.5 * Math.cos((Math.PI * p) / DOWNSTROKE) : 0.5 + 0.5 * Math.cos((Math.PI * (p - DOWNSTROKE)) / (1 - DOWNSTROKE))
}

/** How far up the wings stand in flight (rad), so many radians into its beats. `hurry`: no gliding. */
export function wingsAloft(flap: 'flutter' | 'buzz', g: BugGait, beat: number, t: number, hurry: boolean): number {
  if (flap === 'buzz') return g.wingSwing * Math.sin(beat)
  const p = beat / Math.PI
  // now and then a glide: the wings stop where they are widest for a moment
  const held = hurry || g.glide <= 0 ? 0 : clamp((Math.sin(t * GLIDE_RATE) - Math.cos(Math.PI * g.glide)) / GLIDE_EASE, 0, 1)
  const open = clap(p - Math.floor(p))
  return g.wingRest * 0.5 + g.wingSwing * (open + (GLIDE_OPEN - open) * held) - g.wingSwing * 0.35
}

/** …and sitting: butterflies open and close them, what folds its wings holds them still. */
export function wingsAtRest(flap: 'flutter' | 'buzz', g: BugGait, t: number): number {
  if (flap === 'buzz' || g.wingRest <= 0.2) return 0
  const breath = g.wingRest * (0.7 + 0.6 * Math.sin(t * WING_BREATH))
  const shut = smooth((Math.sin(t * SHUT_RATE) - 0.15) / 0.35)
  return breath + (SHUT - breath) * shut
}

/** Looking about (rad/s), and how sharply it turns between holding one side and the other. */
const LOOK_RATE = 0.9
const LOOK_SNAP = 2.5
/** A look about: holds to one side, turns, holds to the other (−1…1). */
export const lookAbout = (t: number): number => Math.tanh(LOOK_SNAP * Math.sin(t * LOOK_RATE)) / Math.tanh(LOOK_SNAP)

/** How big it is `since` seconds into its flight for good that lasts `lasts`: it is gone (small) only at the end. */
export const fadeOff = (since: number, lasts: number): number => smooth((lasts - since) / (lasts * 0.25))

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
