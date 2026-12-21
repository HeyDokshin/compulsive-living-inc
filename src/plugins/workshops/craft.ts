/**
 * A mentor at work: one short cycle per craft — the wall of a pot rises on the wheel, the shuttle passes
 * between the threads, a withy bends round the stakes. Pure numbers (no three.js): where the tool is in
 * its cycle, and the two paw angles that keep the paws on it. A talk stops the tool where it is; the paws
 * stay on it and the head comes up.
 *
 * Everything is in blocks, in the mentor's own frame: x to their right, y up from the floor, z ahead.
 * The sizes mirror `content/workshops/rigs.json5` (checked in `tests/plugins/workshops/workshop-craft.test.ts`).
 */
export type CraftKind = 'throw' | 'weave' | 'plait'

/** The mentors' build: where an arm hangs from, and how long it is. */
export const MENTOR = { shoulder: { x: 0.324, y: 0.729, z: 0.081 }, arm: 0.324 } as const

interface Craft {
  /** How far ahead of the mentor the tool's middle stands. */
  at: number
  /** Height of the moving part's own origin. */
  workAt: number
  /** How far the mentor leans over the work (radians), and how much of it stays in a talk. */
  lean: number
  /** Whole turns of the wheel per cycle (0: nothing spins). */
  turns: number
}
export const CRAFTS: Record<CraftKind, Craft> = {
  throw: { at: 0.56, workAt: 0.5, lean: 0.26, turns: 3 },
  weave: { at: 0.54, workAt: 0.5625, lean: 0.24, turns: 0 },
  plait: { at: 0.54, workAt: 0.5625, lean: 0.25, turns: 0 },
}
/** The pot: the wall's height at rest and pulled up, its radius, and the height it is drawn at. */
export const POT = { low: 0.1, high: 0.24, radius: 0.125, drawn: 0.125 } as const
/** The loom: how far the shuttle goes each way, how far the beater comes. */
export const LOOM = { reach: 0.13, beat: 0.02 } as const
/** The basket: where the withy is held down, its length, its angle standing and laid (radians from level). */
export const WITHY = { x: -0.125, length: 0.25, up: 0.74, down: 0.2 } as const
const LEAN_IN_TALK = 0.92
const LOOK_DOWN = 0.12

export interface CraftState {
  /** Place in the cycle, 0…1. */
  phase: number
  /** 0 working … 1 stopped for a talk. */
  hold: number
  /** How far the wheel has turned (radians). */
  turns: number
}
interface Arm {
  /** Rotation about x (negative: forward). */
  pitch: number
  /** Rotation about z (towards the middle or away). */
  spread: number
}
export interface CraftPose {
  armL: Arm
  armR: Arm
  /** The body bends over the work (rotation about x at the feet). */
  lean: number
  /** The head: down at the work, level in a talk. */
  nod: number
  /** The moving part, 0…1: the wall's height, the beater's pull, the withy's bend. */
  work: number
  /** The wheel (radians). */
  spin: number
  /** The shuttle, −1…1. */
  slide: number
}
export const freshCraft = (): CraftState => ({ phase: 0, hold: 0, turns: 0 })
export const freshPose = (): CraftPose => ({
  armL: { pitch: 0, spread: 0 },
  armR: { pitch: 0, spread: 0 },
  lean: 0,
  nod: 0,
  work: 0,
  spin: 0,
  slide: 0,
})

const TAU = Math.PI * 2
const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))

/** A frame on: the work goes on, or slows to a stop for a talk and starts again after it. */
export function stepCraft(s: CraftState, dt: number, talking: boolean, pace: { cycle: number; settle: number }): void {
  const d = dt / pace.settle
  s.hold = talking ? Math.min(1, s.hold + d) : Math.max(0, s.hold - d)
  const go = (1 - smooth(s.hold)) * (dt / pace.cycle)
  s.phase = (s.phase + go) % 1
  s.turns += go * TAU
}

const point = { x: 0, y: 0, z: 0 }
/** Where a paw rests on the tool (side −1 left, 1 right), for the tool as the pose has it. */
function contact(kind: CraftKind, pose: CraftPose, side: number): typeof point {
  const c = CRAFTS[kind]
  if (kind === 'throw') {
    // both paws on the wall, just under the rim
    point.x = side * (POT.radius + 0.015)
    point.y = c.workAt + POT.low + (POT.high - POT.low) * pose.work - 0.03
    point.z = c.at - 0.04
  } else if (kind === 'weave') {
    // each paw waits at its side for the shuttle, and comes back with the beater
    point.x = side * (LOOM.reach + 0.01)
    point.y = c.workAt + 0.02 + 0.02 * Math.max(0, side * pose.slide)
    point.z = c.at - 0.03 - LOOM.beat * pose.work
  } else if (side < 0) {
    // the left paw holds the withy down where it starts
    point.x = WITHY.x - 0.01
    point.y = c.workAt + 0.02 - 0.01 * pose.work
    point.z = c.at - 0.04
  } else {
    // the right one brings its free end round
    const a = WITHY.up + (WITHY.down - WITHY.up) * pose.work
    point.x = WITHY.x + WITHY.length * Math.cos(a)
    point.y = c.workAt + WITHY.length * Math.sin(a)
    point.z = c.at - 0.04
  }
  return point
}
/** The same point as the leaning body sees it, from the shoulder. */
function fromShoulder(p: typeof point, lean: number, side: number): typeof point {
  const cos = Math.cos(lean)
  const sin = Math.sin(lean)
  const y = p.y * cos + p.z * sin
  const z = -p.y * sin + p.z * cos
  p.x -= side * MENTOR.shoulder.x
  p.y = y - MENTOR.shoulder.y
  p.z = z - MENTOR.shoulder.z
  return p
}
function reach(kind: CraftKind, pose: CraftPose, side: number, arm: Arm): void {
  const v = fromShoulder(contact(kind, pose, side), pose.lean, side)
  const far = Math.hypot(v.x, v.y, v.z)
  arm.spread = Math.asin(Math.max(-1, Math.min(1, v.x / far)))
  arm.pitch = Math.atan2(-v.z, -v.y)
}

/** The pose at this place in the cycle. Writes into `out` and returns it. */
export function craftPose(kind: CraftKind, s: CraftState, out: CraftPose): CraftPose {
  const c = CRAFTS[kind]
  const p = s.phase
  const talk = smooth(s.hold)
  out.slide = 0
  if (kind === 'throw') {
    // pulled up, held, pressed back down to start again
    out.work = p < 0.6 ? smooth(p / 0.6) : p < 0.7 ? 1 : 1 - smooth((p - 0.7) / 0.3)
  } else if (kind === 'weave') {
    out.slide = Math.sin(p * TAU)
    // the beater comes each time the shuttle is through
    out.work = (1 - Math.cos(p * TAU * 2)) / 2
  } else out.work = (1 - Math.cos(p * TAU)) / 2
  out.spin = s.turns * c.turns
  out.lean = c.lean * (1 + 0.12 * Math.sin(p * TAU)) * (1 - (1 - LEAN_IN_TALK) * talk)
  out.nod = LOOK_DOWN * (1 - talk) - out.lean * talk
  reach(kind, out, -1, out.armL)
  reach(kind, out, 1, out.armR)
  return out
}

/** How far a paw is from where it should rest on the tool (blocks). */
export function pawGap(kind: CraftKind, pose: CraftPose, side: number): number {
  const arm = side < 0 ? pose.armL : pose.armR
  const v = fromShoulder(contact(kind, pose, side), pose.lean, side)
  const flat = MENTOR.arm * Math.cos(arm.spread)
  return Math.hypot(v.x - MENTOR.arm * Math.sin(arm.spread), v.y + flat * Math.cos(arm.pitch), v.z + flat * Math.sin(arm.pitch))
}

/** Looking at someone `yaw` to the side: the head turns as far as it can, the body takes the rest. */
export function headTurn(yaw: number, most: number, out: { head: number; body: number }): void {
  const rel = Math.atan2(Math.sin(yaw), Math.cos(yaw))
  out.head = Math.max(-most, Math.min(most, rel))
  out.body = rel - out.head
}
