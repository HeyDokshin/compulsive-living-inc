/**
 * Where the middle of a square plot goes when it is made bigger in place (a building that grew in an
 * older save): its front (+z) and right (+x) edges stay where they were, so its door keeps its row, and
 * it takes the cells behind it and to its left.
 */
export function regrow(at: { x: number; z: number }, was: number, size: number): { x: number; z: number } {
  const by = (was - size) / 2
  return { x: at.x + by, z: at.z + by }
}

/**
 * The same for a plot that is not square (a shop wider than deep): the middle of a `was.w` × `was.d` plot made
 * `now.w` × `now.d` in place, its front (+z) and right (+x) edges where they were.
 */
export function regrowPlot(at: { x: number; z: number }, was: { w: number; d: number }, now: { w: number; d: number }): { x: number; z: number } {
  return { x: at.x + (was.w - now.w) / 2, z: at.z + (was.d - now.d) / 2 }
}
