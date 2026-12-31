/**
 * A mentor at work: one short cycle per craft — the wall of a pot rises on the wheel, the shuttle passes
 * between the threads, a withy bends round the stakes. Pure numbers (no three.js): where the tool is in
 * its cycle, and where each hand takes hold of it. A talk stops the tool where it is.
 *
 * Everything is in blocks, in the mentor's own frame as they stand at the tool: x to their left, y up from the
 * floor, z ahead. The sizes mirror `content/workshops/rigs.json5` (checked in `tests/plugins/workshops/workshop-craft.test.ts`).
 */
import type { HandSpot } from '@sdk'

export type CraftKind = 'throw' | 'weave' | 'plait'

interface Craft {
  /** How far ahead of the mentor the tool's middle stands: as near as the body lets it, so that the arms get there. */
  at: number
  /** Height of the moving part's own origin. */
  workAt: number
  /** Whole turns of the wheel per cycle (0: nothing spins). */
  turns: number
}
export const CRAFTS: Record<CraftKind, Craft> = {
  throw: { at: 0.44, workAt: 0.5, turns: 3 },
  weave: { at: 0.47, workAt: 0.5625, turns: 0 },
  plait: { at: 0.47, workAt: 0.5625, turns: 0 },
}
/** The pot: the wall's height at rest and pulled up, its radius, the height it is drawn at, and how far round to their own side the hands are on it (radians from its sides). */
export const POT = { low: 0.12, high: 0.25, radius: 0.125, drawn: 0.125, round: 0.8 } as const
/** The loom: how far the shuttle goes each way, how far ahead of the loom's middle the beater hangs and how far it comes, and half the thickness of its bar. */
export const LOOM = { reach: 0.13, beam: 0, beat: 0.02, bar: 0.03 } as const
/** The basket: where the withy is held down, its length, its angle standing and laid (radians from level), how far ahead of the basket's middle it is. */
export const WITHY = { x: -0.125, length: 0.25, up: 0.74, down: 0.2, ahead: 0.03 } as const

export interface CraftState {
  /** Place in the cycle, 0…1. */
  phase: number
  /** 0 working … 1 stopped. */
  hold: number
  /** How far the wheel has turned (radians). */
  turns: number
}
export interface CraftPose {
  /** The moving part, 0…1: the wall's height, the beater's pull, the withy's bend. */
  work: number
  /** The wheel (radians). */
  spin: number
  /** The shuttle, −1…1. */
  slide: number
}
export const freshCraft = (): CraftState => ({ phase: 0, hold: 1, turns: 0 })
export const freshPose = (): CraftPose => ({ work: 0, spin: 0, slide: 0 })
export const freshSpot = (): HandSpot => ({ x: 0, y: 0, z: 0, dx: 0, dy: 1, dz: 0 })

const TAU = Math.PI * 2
const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))

/** A frame on: the work goes on, or slows to a stop (a talk, hands off the tool) and starts again after it. */
export function stepCraft(s: CraftState, dt: number, stopped: boolean, pace: { cycle: number; settle: number }): void {
  const d = dt / pace.settle
  s.hold = stopped ? Math.min(1, s.hold + d) : Math.max(0, s.hold - d)
  const go = (1 - smooth(s.hold)) * (dt / pace.cycle)
  s.phase = (s.phase + go) % 1
  s.turns += go * TAU
}

/** The tool at this place in the cycle. Writes into `out` and returns it. */
export function craftPose(kind: CraftKind, s: CraftState, out: CraftPose): CraftPose {
  const p = s.phase
  out.slide = 0
  if (kind === 'throw') {
    // pulled up, held, pressed back down to start again
    out.work = p < 0.6 ? smooth(p / 0.6) : p < 0.7 ? 1 : 1 - smooth((p - 0.7) / 0.3)
  } else if (kind === 'weave') {
    out.slide = Math.sin(p * TAU)
    // the beater comes each time the shuttle is through
    out.work = (1 - Math.cos(p * TAU * 2)) / 2
  } else out.work = (1 - Math.cos(p * TAU)) / 2
  out.spin = s.turns * CRAFTS[kind].turns
  return out
}

/** The withy's angle at this bend (radians from level). */
export const withyAt = (work: number): number => WITHY.up + (WITHY.down - WITHY.up) * work

/** Where a hand takes hold of the tool (`side` 1: the left one, −1: the right one), as the pose has it, and which way that runs to the thumb. Writes into `out` and returns it. */
export function contact(kind: CraftKind, pose: CraftPose, side: 1 | -1, out: HandSpot): HandSpot {
  const c = CRAFTS[kind]
  out.dx = out.dy = out.dz = 0
  if (kind === 'throw') {
    // both hands on the wall, at its rim, the thumbs up
    out.x = side * (POT.radius + 0.015) * Math.cos(POT.round)
    out.y = c.workAt + POT.low + (POT.high - POT.low) * pose.work
    out.z = c.at - (POT.radius + 0.015) * Math.sin(POT.round)
    out.dy = 1
  } else if (kind === 'weave') {
    // each on its end of the beater's bar: they come with it once the shuttle is through
    out.x = side * (LOOM.reach + 0.01)
    out.y = c.workAt + LOOM.bar
    out.z = c.at + LOOM.beam + LOOM.bar - LOOM.beat * pose.work
    out.dx = -side
  } else {
    // the right hand holds the withy down where it starts, the left one brings its free end round
    const a = withyAt(pose.work)
    const along = side < 0 ? 0.01 : WITHY.length - 0.01
    out.x = WITHY.x + along * Math.cos(a)
    out.y = c.workAt + along * Math.sin(a) + 0.02
    out.z = c.at + WITHY.ahead
    out.dx = -side * Math.cos(a)
    out.dy = -side * Math.sin(a)
  }
  return out
}
