/** Something that stands somewhere and is spoken of: the camera goes to look at it (`cutscene:talk.show`). */
export interface Place {
  /** The middle of its foot. */
  x: number
  y: number
  z: number
  /** Half its width or depth, whichever is more, and its height (blocks). */
  reach: number
  height: number
  /** Which way its front looks (rotY): it is seen from there if nothing is in the way. */
  front?: number
  /** From behind it is as good (a trail). */
  bothWays?: boolean
}
