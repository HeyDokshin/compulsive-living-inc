/** The head of someone in a conversation: turned to whom they talk with, up to a taller one — pure, testable. */

/** Degrees to the character's own left and up; `held`: it is in a conversation (or on its way back from one). */
export interface HeadPose {
  turn: number
  up: number
  held: boolean
}

export interface HeadSettings {
  headTurn: number
  headLift: number
}

/** Seconds to turn to someone, and back. */
const TURN = 0.18
const DEG = 180 / Math.PI
/** This much of the way up or down is the head's, the rest the eyes'. */
const SHARE = 0.6
/** Straighter than this (degrees), it is given back. */
const STRAIGHT = 0.5

const within = (x: number, most: number) => Math.max(-most, Math.min(most, x))

/** A step towards the other's eyes (`at`: from one's own, in one's own space, facing +z), `mood` degrees over that; null: straight again. */
export function headTo(head: HeadPose, at: { x: number; y: number; z: number } | null, mood: number, cfg: HeadSettings, dt: number): void {
  if (!at && !head.held) return
  const turn = at ? within(Math.atan2(at.x, at.z) * DEG, cfg.headTurn) : 0
  const up = at ? within(Math.atan2(at.y, Math.hypot(at.x, at.z)) * DEG * SHARE, cfg.headLift) + mood : 0
  const k = 1 - Math.exp(-dt / TURN)
  head.turn += (turn - head.turn) * k
  head.up += (up - head.up) * k
  head.held = !!at || Math.abs(head.turn) + Math.abs(head.up) > STRAIGHT
  if (!head.held) head.turn = head.up = 0
}
