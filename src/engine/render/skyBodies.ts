/**
 * The sun and the moon as they are painted in the sky. Their light keeps to the side of the picture and never comes
 * from under `light.minElevation`; the discs do rise from the sea and sink into it, over the drawn horizon.
 */
import type { Vector3 } from 'three'

/** From sunrise to sunset by the hour of light; the moon has the other half of the day. */
const RISE = 6
const HALF = 12

/** How far the sun (or by night the moon) is on its way: 0 it rises … 1 it sets. */
export function wayAcross(hour: number, night: boolean): number {
  const h = (((hour - RISE - (night ? HALF : 0)) % 24) + 24) % 24
  // (just before it rises: a little below 0, not a day late)
  return (h > 18 ? h - 24 : h) / HALF
}

/** How high over the drawn horizon a body stands (radians) that climbs `high` degrees; below 0 it is under the sea. */
export function bodyHeight(way: number, high: number): number {
  return (Math.sin(Math.max(-0.5, Math.min(1.5, way)) * Math.PI) * high * Math.PI) / 180
}

/**
 * The direction to a point of the sky `height` over the drawn horizon (at `horizon`, both radians) towards `azimuth`
 * (degrees, as `light.sunAzimuth`), into `out`. False: it is beside or behind the camera.
 */
export function towards(out: Vector3, azimuth: number, height: number, horizon: number, forward: { x: number; y: number }): boolean {
  const a = (azimuth * Math.PI) / 180
  const x = Math.sin(a)
  const z = Math.cos(a)
  const ahead = x * forward.x + z * forward.y
  if (ahead < 0.2) return false
  // the horizon is a straight line across the picture: heights are counted along the camera's way, not each its own
  out.set(x / ahead, Math.tan(Math.min(1.5, horizon + height)), z / ahead).normalize()
  return true
}
