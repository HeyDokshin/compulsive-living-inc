import type { Entity } from '@sdk'
import type { Room } from './ids'
import type { Steps } from './room'

/** Somebody on the stairs: carried along the steps as they are drawn, off them in one room and onto them in the next. */
export interface Climb {
  who: Entity
  to: Room
  steps: Steps
  room: Room
  /** Along the way (see `onSteps`), how fast (cells a second), and from where one came up to it. */
  s: number
  pace: number
  from: { x: number; y: number; z: number }
  near: number
  /** Coming off them in the new room. */
  arriving: boolean
  heard: number
  unlock: () => void
}
