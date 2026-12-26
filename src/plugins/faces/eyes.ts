/** The eyes and mouth of skinned characters: what each expression makes of them, and how they get there — pure, testable. */
import type { EyePose } from '@sdk'
import type { Expression } from './mood'

/** How a face rests in an expression (the look is added by whoever plays it). */
type Rest = Omit<EyePose, 'lookX' | 'lookY' | 'talk'> & { readonly mouth: number; readonly up: number; readonly aside: number }

/** Calm, one smiles a little with the lips shut. */
const CALM: Rest = { shut: 0, smile: 0, wink: 0, slope: 0, wide: 0, brow: 0, mouth: 0, round: 0, curve: 0.55, up: 0, aside: 0 }
const rest = (o: Partial<Rest>): Rest => ({ ...CALM, ...o })
const RESTS: Record<Expression, Rest> = {
  neutral: CALM,
  happy: rest({ shut: 1, smile: 1, brow: 0.35, curve: 1 }),
  joy: rest({ shut: 1, smile: 1, brow: 0.6, mouth: 0.75, curve: 1 }),
  love: rest({ shut: 1, smile: 1, brow: 0.4, mouth: 0.3, curve: 1 }),
  sad: rest({ shut: 0.24, slope: -0.75, brow: 0.3, curve: -0.85, up: -0.5 }),
  worried: rest({ shut: 0.1, slope: -0.6, brow: 0.4, curve: -0.5 }),
  angry: rest({ shut: 0.3, slope: 0.85, brow: -0.6, curve: -0.6 }),
  surprised: rest({ wide: 0.17, brow: 1, mouth: 0.42, round: 1, curve: 0, up: 0.15 }),
  sleepy: rest({ shut: 0.58, brow: -0.2, curve: 0.15, up: -0.3 }),
  shy: rest({ shut: 0.18, slope: -0.25, curve: 0.35, up: -0.8, aside: 0.5 }),
  thinking: rest({ shut: 0.12, brow: 0.5, curve: -0.15, up: 0.85, aside: 0.7 }),
  wink: rest({ wink: 1, smile: 1, brow: 0.2, curve: 0.9 }),
  focus: rest({ shut: 0.28, slope: 0.3, brow: -0.3, curve: 0 }),
}

/** How a mood holds the head: −1 hanging … 1 up. */
export const moodLift = (expr: Expression): number => RESTS[expr].up

/** A quiet mouth is open no wider than this. */
const QUIET = 0.02
/** How far smiling eyes are shut while they look into others. */
const MEETING = 0.08
/** How far the brows go up with a stressed syllable. */
const BEAT = 0.4

/** Seconds the lids and the mouth take into an expression, the lips after a syllable, the eyes to a new spot. */
const EASE = { lids: 0.09, lips: 0.024, look: 0.045 } as const

/**
 * What a face is after next; `lookX`, `lookY`: where it means to look, `blink` 0…1. Speaking, the mouth is what the lips
 * say (`talk`, `round`) and nothing else; `quiet`: it stays shut whatever the mood (listening, or the line is said).
 */
export interface FaceAim {
  expr: Expression
  lookX: number
  lookY: number
  blink: number
  speaks: boolean
  quiet: boolean
  /** They look someone in the eyes: glad, they smile with the mouth and keep their eyes open. */
  meets: boolean
  talk: number
  round: number
  beat: number
}

/** A step towards the aim. A blink goes over whatever the lids do (closed ones have nothing to blink with). */
export function playEyes(pose: EyePose, held: EyePose, aim: FaceAim, dt: number): void {
  const to = RESTS[aim.expr]
  const lids = 1 - Math.exp(-dt / EASE.lids)
  const look = 1 - Math.exp(-dt / EASE.look)
  const lips = 1 - Math.exp(-dt / EASE.lips)
  held.shut += ((aim.meets && aim.expr === 'happy' ? MEETING : to.shut) - held.shut) * lids
  // (an open eye turns into an arc only as it closes: which way it will close is settled while it is still open)
  held.smile += (to.smile - held.smile) * (held.shut + held.wink < 0.15 ? 1 : lids)
  held.wink += (to.wink - held.wink) * lids
  held.slope += (to.slope - held.slope) * lids
  held.wide += (to.wide - held.wide) * lids
  held.lookX += (clamp(aim.lookX + to.aside) - held.lookX) * look
  held.lookY += (clamp(aim.lookY + to.up) - held.lookY) * look
  held.brow += (to.brow + aim.beat * BEAT - held.brow) * lids
  const mouth = aim.speaks ? aim.talk : aim.quiet ? Math.min(QUIET, to.mouth) : to.mouth
  held.talk += (mouth - held.talk) * lips
  // (a mouth nearly shut takes its next form at once: it opens as what it is)
  held.round += ((aim.speaks ? aim.round : to.round) - held.round) * (held.talk < 0.1 ? 1 : lips)
  held.curve += (to.curve - held.curve) * lids
  Object.assign(pose, held)
  const shutting = Math.max(held.shut, aim.blink)
  // blinking, the lid comes down over the eye, whatever a smile would do with it
  if (aim.blink > held.shut) pose.smile *= held.shut
  pose.shut = shutting
}

const clamp = (x: number) => Math.max(-1, Math.min(1, x))

/** Where eyes wander while nothing holds them: a glance to a side now and then, mostly ahead. */
export interface Wander {
  x: number
  y: number
  /** Seconds until the next one. */
  next: number
}

export function wander(w: Wander, dt: number, rand: () => number): void {
  w.next -= dt
  if (w.next > 0) return
  const away = rand() < 0.55
  w.x = away ? (rand() * 2 - 1) * 0.75 : 0
  w.y = away ? (rand() * 2 - 1) * 0.35 : 0
  w.next = away ? 0.5 + rand() * 1.1 : 1.2 + rand() * 3
}
