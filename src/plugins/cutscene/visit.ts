/** While someone speaks of a place the two look that way, and the camera goes there; then it comes back to them. */
import type { CameraShot, PluginApi } from '@sdk'
import type { Place } from '@shared/place'
import { uiZoom } from '@shared/uiZoom'
import { flightSeconds, flyAt, placeShot, type FlightSettings, type Picture } from './flight'
import type { Shot } from './shot'

export interface VisitSettings extends FlightSettings {
  /** They point at it for so long before the camera leaves them (s). */
  pointFor: number
  /** It goes on turning round the place (degrees a second). */
  placeDrift: number
}

/** The longest step of a flight (s). */
const LONGEST = 1 / 20

const none = (): Shot => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, zoom: 1, clip: 1 })
/** Sides a place is looked at from: turned so far from its front (degrees); it is a little nicer at an angle. */
const SIDES = [28, -28, 52, -52, 5, 90, -90, 135, -135, 180]

export function setupVisits(api: PluginApi, cfg: VisitSettings, standsThere: (x: number, y: number, z: number) => boolean) {
  let place: Place | null = null
  /** The camera is there, or on its way there or back. */
  let away = false
  let linger = 0
  let flown = 0
  /** How long this flight takes (0: not worked out yet). */
  let seconds = 0
  /** …and for how long this place has been looked at. */
  let since = 0
  const from = none()
  const to = none()
  const at = none()

  /** How much of the place is hidden from that side. */
  const hidden = (p: Place, yaw: number): number => {
    const a = (yaw * Math.PI) / 180
    const pitch = (cfg.placePitch * Math.PI) / 180
    const ux = Math.sin(a) * Math.cos(pitch)
    const uy = Math.sin(pitch)
    const uz = Math.cos(a) * Math.cos(pitch)
    let score = 0
    for (let side = -1; side <= 1; side++)
      for (const h of [0.35, 0.9]) {
        // from its near edge towards the camera
        const x0 = p.x + Math.cos(a) * side * p.reach * 0.8 + Math.sin(a) * p.reach
        const z0 = p.z - Math.sin(a) * side * p.reach * 0.8 + Math.cos(a) * p.reach
        for (let d = 0.8; d < 16; d += 0.5) {
          const x = Math.floor(x0 + ux * d)
          const y = p.y + p.height * h + uy * d
          const z = Math.floor(z0 + uz * d)
          if (api.world.isSolid(x, Math.floor(y), z) || standsThere(x, y, z)) {
            score++
            break
          }
        }
      }
    return score
  }
  const bestSide = (p: Place): number => {
    const front = ((p.front ?? (api.render.camera.targetYaw * Math.PI) / 180) * 180) / Math.PI
    let best = front
    let least = Infinity
    for (const way of p.bothWays ? [front, front + 180] : [front])
      SIDES.forEach((side, i) => {
        // (rather a side near the front with a twig before it than a clear view of the back)
        const score = hidden(p, way + side) + i * 0.3
        if (score < least) {
          least = score
          best = way + side
        }
      })
    return best
  }
  const picture = (): Picture => {
    const { viewSize } = api.engineConfig.camera
    if (typeof window === 'undefined') return { aspect: 1.6, words: 0, viewSize }
    const high = Math.max(1, window.innerHeight)
    return { aspect: window.innerWidth / high, words: (cfg.placeWords * uiZoom()) / high, viewSize }
  }
  const leave = (take: CameraShot) => {
    Object.assign(from, { x: take.target.x, y: take.target.y, z: take.target.z, yaw: take.yaw, pitch: take.pitch, zoom: take.zoom, clip: take.clip })
    flown = 0
  }

  return {
    get place() {
      return place
    },
    get away() {
      return away
    },
    /** Look at this next (null: back at the two). */
    show(next: Place | null, take: CameraShot | null): void {
      place = next
      since = seconds = 0
      if (next) placeShot(next, bestSide(next), picture(), cfg, to)
      if (away && take) leave(take)
      else linger = cfg.pointFor
    },
    /** A frame of it: true while the shot is the visit's to move. `home`: the shot of the two. */
    run(take: CameraShot, home: Shot, dt: number): boolean {
      if (!away) {
        if (!place || (linger -= dt) > 0) return false
        away = true
        leave(take)
      }
      if (!place) Object.assign(to, home)
      if (!seconds) seconds = flightSeconds(from, to, cfg)
      // (after a frame that took long it goes on from where it was, not from where it would have been)
      const step = Math.min(dt, LONGEST)
      flown = Math.min(1, flown + step / seconds)
      since += step
      flyAt(from, to, flown, cfg, at)
      take.target.set(at.x, at.y, at.z)
      // (it turns on from the start, so that arriving is not a stop)
      take.yaw = at.yaw + (place ? since * cfg.placeDrift : 0)
      take.pitch = at.pitch
      take.zoom = at.zoom
      take.clip = at.clip
      if (!place && flown === 1) away = false
      return true
    },
    end(): void {
      place = null
      away = false
    },
  }
}
