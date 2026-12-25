/** The camera going from one thing to another far off: up over the island and down again (pure, tested in tests/plugins/cutscene/flight.test.ts). */
import type { Place } from '@shared/place'
import type { Shot } from './shot'

const DEG = 180 / Math.PI

export interface FlightSettings {
  /** Degrees above the horizon a place is seen from. */
  placePitch: number
  /** Room round it: how many times its own size the picture shows. */
  placeRoom: number
  /** The words take so many pixels of the picture's foot (at the interface's usual size): the place is whole above them. */
  placeWords: number
  /** A flight takes so long and so much more for every block of the way, and `flyMost` at the most (s). */
  flySeconds: number
  flyPerBlock: number
  flyMost: number
  /** Over a long way it rises: no closer than this zoom for every hundred blocks of it… and looks down by so many degrees more. */
  flyZoom: number
  flyPitch: number
}

/** The most of the picture the words may take: on a very low screen the place goes under them rather than shrink to nothing. */
const MOST_WORDS = 0.45

/** The picture a place is to fit in: its width / height, the share of its height the words take, blocks across that height at zoom 1. */
export interface Picture {
  aspect: number
  words: number
  viewSize: number
}

/** `place` whole in the picture above the words, seen from `yaw` (degrees). */
export function placeShot(place: Place, yaw: number, picture: Picture, c: FlightSettings, out: Shot): Shot {
  const words = Math.min(MOST_WORDS, picture.words)
  const pitch = c.placePitch / DEG
  const deep = place.height * Math.cos(pitch) + 2 * place.reach * Math.sin(pitch)
  const half = Math.max(deep / 2 / (1 - words), place.reach / Math.max(0.2, picture.aspect)) * c.placeRoom
  out.zoom = picture.viewSize / 2 / half
  out.yaw = yaw
  out.pitch = c.placePitch
  // looking at a point nearer the camera puts the place itself higher
  const nearer = (half * words) / Math.max(0.2, Math.sin(pitch))
  out.x = place.x + Math.sin(yaw / DEG) * nearer
  out.y = place.y + place.height / 2
  out.z = place.z + Math.cos(yaw / DEG) * nearer
  // (nothing is cut away: what stood in the way was looked round)
  out.clip = 200
  return out
}

export const flightSeconds = (from: Shot, to: Shot, c: FlightSettings): number =>
  Math.min(c.flyMost, c.flySeconds + Math.hypot(to.x - from.x, to.z - from.z) * c.flyPerBlock)

const mix = (a: number, b: number, k: number) => a + (b - a) * k

/** `f` of the way (0…1) from one shot to another. */
export function flyAt(from: Shot, to: Shot, f: number, c: FlightSettings, out: Shot): Shot {
  const k = f * f * f * (f * (f * 6 - 15) + 10)
  const way = Math.hypot(to.x - from.x, to.z - from.z)
  const up = Math.sin(Math.PI * k)
  out.x = mix(from.x, to.x, k)
  out.y = mix(from.y, to.y, k)
  out.z = mix(from.z, to.z, k)
  const zoom = from.zoom * Math.pow(to.zoom / from.zoom, k)
  // over a long way the picture takes in more of it; a short one is a turn of the head
  const high = Math.min(zoom, (c.flyZoom * 100) / Math.max(1, way))
  out.zoom = zoom * Math.pow(high / zoom, up)
  out.pitch = mix(from.pitch, to.pitch, k) + up * c.flyPitch * Math.min(1, way / 40)
  out.yaw = from.yaw + (((((to.yaw - from.yaw) % 360) + 540) % 360) - 180) * k
  // the cut before the two who talk is gone as soon as it leaves them, and comes back only as it arrives
  out.clip = mix(from.clip, to.clip, to.clip > from.clip ? Math.min(1, k * 6) : Math.max(0, k * 6 - 5))
  return out
}
