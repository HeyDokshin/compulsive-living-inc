/**
 * What the island camera can see, worked out on the ground (pure math, tested). Knows about the
 * curved world: things far ahead sink towards the horizon, so a plain frustum test of their unbent
 * position would hide them too early when zoomed out.
 */
import { horizonTouch } from './horizon'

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
  /**
   * The horizon of the rolled world, seen from the camera (see `aimCull`): past `horizonFrom` (forward of the
   * curvature origin) what lies under the line `horizonTop - horizonSlope · forward` is behind the edge of the world.
   * Left out where nothing solid is known to stand in the way (a flat world, a room).
   */
  horizonFrom?: number
  horizonTop?: number
  horizonSlope?: number
  /**
   * Seen from the eyes (0 = not at all … 1 = wholly): the camera stands at (`eyeX`, `eyeY`, `eyeZ`) and looks along
   * the same direction, up by the angle whose sine and cosine are `eyeSin` and `eyeCos` (level if left out), through a
   * lens whose half angles have the tangents `eyeTanW` and `eyeTanH`. On the way between the two views what either
   * one shows is drawn.
   */
  eyes?: number
  eyeX?: number
  eyeY?: number
  eyeZ?: number
  eyeTanW?: number
  eyeTanH?: number
  eyeSin?: number
  eyeCos?: number
}

/** How fast the world rolls away now: `eyes` = 0 from above … 1 from the eyes (see `style.eyeCurvature`). */
export function shownCurvature(style: { curvature: number; eyeCurvature: number }, eyes: number): number {
  return style.curvature + (Math.min(style.curvature, style.eyeCurvature) - style.curvature) * eyes
}

type Roll = { curvature: number; eyeCurvature: number }
const closedRoll: Roll = { curvature: 0, eyeCurvature: 0 }

/** How the world rolls where the player is: as the style says under the sky, by `interior.curvature` in a closed room (its walls and floor are straight). */
export function rollOf(cfg: { style: Roll; interior: { curvature: number } }, outdoors: boolean): Roll {
  if (outdoors) return cfg.style
  closedRoll.curvature = closedRoll.eyeCurvature = cfg.interior.curvature
  return closedRoll
}

/** Can a ball at (x, y, z) with radius r show up in the picture? */
export function inView(v: CullView, x: number, y: number, z: number, r: number): boolean {
  const dx = x - v.x
  const dz = z - v.z
  const fwd = dx * v.fx + dz * v.fz
  const right = dx * -v.fz + dz * v.fx
  const pad = r + v.margin
  const fromCurveOrigin = fwd + (v.curveOffset ?? 0)
  // behind the horizon: its nearest, highest point is still under the line of sight that grazes the edge of the world
  if (v.horizonFrom !== undefined) {
    const near = fromCurveOrigin - pad
    if (near > v.horizonFrom && y + pad - v.curvature * near * near < v.horizonTop! - v.horizonSlope! * near) return false
  }
  const drop = v.curvature * fromCurveOrigin * fromCurveOrigin
  if (v.eyes) {
    const ex = x - v.eyeX!
    const ez = z - v.eyeZ!
    const flat = ex * v.fx + ez * v.fz
    const high = y - drop - v.eyeY!
    const sin = v.eyeSin ?? 0
    const cos = v.eyeCos ?? 1
    const ahead = flat * cos + high * sin
    const tw = v.eyeTanW!
    const th = v.eyeTanH!
    const seen =
      ahead > -pad &&
      Math.abs(ex * -v.fz + ez * v.fx) <= ahead * tw + pad * Math.sqrt(1 + tw * tw) &&
      Math.abs(high * cos - flat * sin) <= ahead * th + pad * Math.sqrt(1 + th * th)
    if (seen || v.eyes >= EYES_ONLY) return seen
  }
  const deep = fwd * Math.cos(v.pitch) - (y - v.y - drop) * Math.sin(v.pitch)
  const wider = v.dist && deep > 0 ? 1 + deep / v.dist : 1
  if (Math.abs(right) > v.halfW * wider + pad) return false
  const up = fwd * Math.sin(v.pitch) + (y - v.y - drop) * Math.cos(v.pitch)
  return Math.abs(up) <= v.halfH * wider + pad
}

/** From here on the camera is at the eyes for good: the view from above no longer adds to the picture. */
const EYES_ONLY = 0.999

/** The shadow map's half width grows by this much at a time (blocks): it doesn't follow every move of the zoom. */
const SHADOW_STEP = 4

/**
 * Half width of the square the shadow map must cover: what the picture shows on the ground, plus `margin`. From the
 * eyes the picture reaches to the horizon, and the zoom of the view from above says nothing of it: `eyeRange` then.
 */
export function shadowHalf(v: Pick<CullView, 'halfW' | 'halfH' | 'pitch' | 'eyes'>, margin: number, max: number, eyeRange: number): number {
  const above = Math.hypot(v.halfW, v.halfH / Math.sin(v.pitch)) + margin
  const eyes = v.eyes ?? 0
  const need = eyes >= EYES_ONLY ? eyeRange : above + (eyeRange - above) * eyes
  return Math.min(max, Math.ceil(need / SHADOW_STEP) * SHADOW_STEP)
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
  /** Where the camera stands. */
  eye?: { x: number; y: number; z: number }
  /** 0 = seen from above … 1 = from the eyes. */
  eyeShown?: number
  /** The lens (degrees up and down, width to height). */
  camera?: { fov: number; aspect: number }
  /** Degrees the eyes look up. */
  eyePitch?: number
}

/**
 * Point the view at what the camera sees now (every frame: nothing is made here).
 * Under `sea` (less `horizonDepth`: water is seen through) the world is solid everywhere, so the rolled world hides
 * what is behind its edge, and that is not drawn either.
 */
export function aimCull(
  c: CullView,
  iso: CullCamera,
  curveCenter: { x: number; z: number },
  style: { curvature: number; eyeCurvature: number },
  render: { cullMargin: number; horizonDepth: number },
  sea?: number,
): void {
  const curvature = shownCurvature(style, iso.eyeShown ?? 0)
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
  c.margin = render.cullMargin
  c.horizonFrom = c.horizonTop = c.horizonSlope = undefined
  const eye = iso.eye
  c.eyes = eye && iso.camera ? (iso.eyeShown ?? 0) : 0
  if (c.eyes) {
    c.eyeX = eye!.x
    c.eyeY = eye!.y
    c.eyeZ = eye!.z
    c.eyeTanH = Math.tan((iso.camera!.fov * Math.PI) / 360)
    c.eyeTanW = c.eyeTanH * iso.camera!.aspect
    const up = ((iso.eyePitch ?? 0) * Math.PI) / 180
    c.eyeSin = Math.sin(up)
    c.eyeCos = Math.cos(up)
  }
  if (sea === undefined || !eye || curvature <= 0) return
  const floor = sea - render.horizonDepth
  // the floor, rolled: y = floor - k·s². The line from the eye that touches it does so at s = touch
  const s = (eye.x - curveCenter.x) * f.x + (eye.z - curveCenter.z) * f.z
  const over = eye.y - floor + curvature * s * s
  if (over <= 0) return // the camera is under the floor
  const touch = horizonTouch(over, s, curvature)
  c.horizonFrom = touch
  c.horizonTop = floor + curvature * touch * touch
  c.horizonSlope = 2 * curvature * touch
}
