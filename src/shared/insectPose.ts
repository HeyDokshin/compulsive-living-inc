/** What an insect's body is told each frame (`insectBody.ts` shows it). */

/** What it is about this frame. Kept by whoever moves it and written over: nothing here is remembered from frame to frame. */
export interface InsectPose {
  /** Where it is: on the ground (x, z), or on a trunk — (−angle · radius, height). */
  a: number
  b: number
  heading: number
  /** Blocks to a unit of its model. */
  size: number
  /** How high it is over what is under it (blocks): a flier's height, a hop. */
  high: number
  /** 0: it stands on its feet … 1: it is in the air, legs drawn in. */
  air: number
  /** Leaning of its own over that of the ground (radians: nose up, over to the right), a turn on the spot. */
  pitch: number
  roll: number
  yaw: number
  /** Crouching (share of its height) and stretching out. */
  low: number
  stretch: number
  /** Wings: how far up they stand (radians), how much they are spread for flight (0: at rest as built … 1), cases open. */
  wing: number
  spread: number
  open: number
  /** Feelers: how wide they feel about (0…1), and how far they lie back (0…1). */
  feel: number
  back: number
  /** Turning its head (radians). */
  look: number
  /** Cleaning its face with the forelegs (0…1), rubbing a hind leg (0…1), rolled up in a ball (0…1). */
  clean: number
  sing: number
  curl: number
  /** An oar's stroke (0…1 through it), or -1. */
  row: number
  /** Seconds of its life: what never stops moves by it. */
  t: number
}

export const newInsectPose = (): InsectPose => ({
  a: 0,
  b: 0,
  heading: 0,
  size: 1,
  high: 0,
  air: 0,
  pitch: 0,
  roll: 0,
  yaw: 0,
  low: 0,
  stretch: 1,
  wing: 0,
  spread: 0,
  open: 0,
  feel: 0,
  back: 0,
  look: 0,
  clean: 0,
  sing: 0,
  curl: 0,
  row: -1,
  t: 0,
})
