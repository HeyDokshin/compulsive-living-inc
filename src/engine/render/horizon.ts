/**
 * The horizon as it is drawn. The world rolls away from the camera's focus (`style.curvature`), so the edge of the sea
 * stands far below eye level: under the usual pitch the sky begins some 27 degrees down. What is painted over the
 * island (the sky's gradient, the clouds, the sun and the moon) is measured from here, not from the level line.
 */
import type { Matrix4, PerspectiveCamera } from 'three'

/**
 * How far ahead of the roll's crest the line of sight grazes the rolled level: `over` — how high the eye stands over it
 * (blocks, the roll under the eye counted), `along` — how far ahead of the crest the eye is (behind it: below zero).
 */
export function horizonTouch(over: number, along: number, curvature: number): number {
  return along + Math.sqrt(over / curvature)
}

export interface DrawnHorizon {
  /** How the line of sight that grazes the sea falls, per block ahead (0: level). */
  slope: number
  /** The same as an angle (radians). */
  angle: number
  /** Where it stands in the picture: a share of its height from the bottom (under 0: all is sky, over 1: none is). */
  row: number
}

/** Where the sea at height `level` ends for this camera, into `out`. `crest`: where the roll begins; `forward`: the way the camera looks (unit, x and z). */
export function aimHorizon(
  out: DrawnHorizon,
  camera: Pick<PerspectiveCamera, 'position' | 'matrixWorld' | 'projectionMatrix'>,
  crest: { x: number; z: number },
  forward: { x: number; y: number },
  level: number,
  curvature: number,
): DrawnHorizon {
  const eye = camera.position
  const along = (eye.x - crest.x) * forward.x + (eye.z - crest.z) * forward.y
  const over = eye.y - level + curvature * along * along
  out.slope = curvature > 0 && over > 0 ? -2 * curvature * horizonTouch(over, along, curvature) : 0
  out.angle = Math.atan(out.slope)
  out.row = rowOf(out.slope, camera.matrixWorld, camera.projectionMatrix, forward)
  return out
}

/** The row of the picture whose lines of sight fall by `slope` (the camera never leans sideways: they are one row). */
function rowOf(slope: number, world: Matrix4, projection: Matrix4, forward: { x: number; y: number }): number {
  const m = world.elements
  const p = projection.elements
  // a line of sight at height v over the middle: v · up − back
  const up = m[5]! - slope * (m[4]! * forward.x + m[6]! * forward.y)
  const ahead = m[9]! - slope * (m[8]! * forward.x + m[10]! * forward.y)
  if (up < 1e-6) return ahead > 0 ? 2 : -1
  return ((ahead / up) * p[5]! - p[9]! + 1) / 2
}
