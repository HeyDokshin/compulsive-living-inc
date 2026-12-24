/** Where the marker hangs at a building's door, and where the arrow at the screen's edge goes when it is off screen (tested in tests/plugins/onboarding/moves.test.ts). */

/** Is a point (normalized device coordinates, −1…1) well inside the screen? */
export const onScreen = (ndcX: number, ndcY: number) => Math.abs(ndcX) < 0.92 && Math.abs(ndcY) < 0.88

export interface EdgeArrow {
  /** Percent of the screen from its left and top. */
  left: number
  top: number
  /** Radians, clockwise on screen from pointing right. */
  angle: number
}

/** The arrow for a point off screen: on the line from the middle to it, just inside the edge, pointing at it. Writes into `out`. */
export function edgeArrow(ndcX: number, ndcY: number, out: EdgeArrow): EdgeArrow {
  const m = Math.max(Math.abs(ndcX) / 0.9, Math.abs(ndcY) / 0.84)
  const ex = ndcX / m
  const ey = ndcY / m
  out.left = (ex * 0.5 + 0.5) * 100
  out.top = (-ey * 0.5 + 0.5) * 100
  out.angle = Math.atan2(-ey, ex)
  return out
}

interface Point {
  x: number
  y: number
  z: number
}

/** The place of the marker before a building's front (+z), at its door. Writes into `out`. */
export function overDoor<P extends Point>(
  building: { transform?: Point; blocker?: { d?: number } },
  door: { side: number; height: number; out: number },
  out: P,
): P {
  const at = building.transform
  if (!at) return out
  out.x = at.x + door.side
  out.y = at.y + door.height
  out.z = at.z + (building.blocker?.d ?? 1) / 2 + door.out
  return out
}
