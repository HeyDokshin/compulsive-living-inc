/**
 * What the island camera can see, worked out on the ground (pure math, tested). Knows about the
 * curved world: things far ahead sink towards the horizon, so a plain frustum test of their unbent
 * position would hide them too early when zoomed out.
 */
export interface CullView {
  /** Camera focus. */
  x: number
  y: number
  z: number
  /** Unit direction the camera looks in, on the ground. */
  fx: number
  fz: number
  /** Half size of the picture in world units. */
  halfW: number
  halfH: number
  /** Camera pitch (radians). */
  pitch: number
  curvature: number
  /** Forward offset from the curvature origin to the camera focus. */
  curveOffset?: number
  /** How far the camera stands from the focus: far things look smaller, so more of them fit. */
  dist?: number
  /** Extra world units around the picture (shadows of things just outside it). */
  margin: number
}

/** Can a ball at (x, y, z) with radius r show up in the picture? */
export function inView(v: CullView, x: number, y: number, z: number, r: number): boolean {
  const dx = x - v.x
  const dz = z - v.z
  const fwd = dx * v.fx + dz * v.fz
  const right = dx * -v.fz + dz * v.fx
  const pad = r + v.margin
  const fromCurveOrigin = fwd + (v.curveOffset ?? 0)
  const drop = v.curvature * fromCurveOrigin * fromCurveOrigin
  const deep = fwd * Math.cos(v.pitch) - (y - v.y - drop) * Math.sin(v.pitch)
  const wider = v.dist && deep > 0 ? 1 + deep / v.dist : 1
  if (Math.abs(right) > v.halfW * wider + pad) return false
  const up = fwd * Math.sin(v.pitch) + (y - v.y - drop) * Math.cos(v.pitch)
  return Math.abs(up) <= v.halfH * wider + pad
}

/** Half width of the square the shadow map must cover: what the picture shows on the ground, plus `margin`. */
export function shadowHalf(v: Pick<CullView, 'halfW' | 'halfH' | 'pitch'>, margin: number, max: number, step = 4): number {
  const need = Math.hypot(v.halfW, v.halfH / Math.sin(v.pitch)) + margin
  return Math.min(max, Math.ceil(need / step) * step)
}

/** The camera, as far as `aimCull` needs it. */
export interface CullCamera {
  forwardXZ(): { x: number; z: number }
  viewTarget: { x: number; y: number; z: number }
  halfWidth: number
  halfHeight: number
  /** Degrees. */
  viewPitch: number
  viewDistance: number
}

/** Point the view at what the camera sees now (every frame: nothing is made here). */
export function aimCull(c: CullView, iso: CullCamera, curveCenter: { x: number; z: number }, curvature: number, margin: number): void {
  const f = iso.forwardXZ()
  const focus = iso.viewTarget
  c.x = focus.x
  c.y = focus.y
  c.z = focus.z
  c.curveOffset = (focus.x - curveCenter.x) * f.x + (focus.z - curveCenter.z) * f.z
  c.fx = f.x
  c.fz = f.z
  c.halfW = iso.halfWidth
  c.halfH = iso.halfHeight
  c.pitch = iso.viewPitch * (Math.PI / 180)
  c.dist = iso.viewDistance
  c.curvature = curvature
  c.margin = margin
}
