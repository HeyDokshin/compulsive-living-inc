/**
 * The ride to the island (pure, tested in tests/plugins/onboarding/onboarding.test.ts): the boat's way in from the open
 * sea to the pier — a gentle S, already moving at the start, slowing to a stop alongside — and the
 * camera's shot along it, from a wide look at the island to exactly the usual view, so that handing
 * the camera back is invisible.
 */

export interface Ride {
  /** Where the boat comes from and where it stops (world XZ). */
  from: { x: number; z: number }
  to: { x: number; z: number }
  /** How far the boat swings to the side on its way (blocks). */
  sway: number
}

export interface BoatPose {
  x: number
  z: number
  /** Direction the bow points (rotY: atan2 of the travel direction's x and z). */
  heading: number
}

/** Share of the way covered at time `u` (0…1): moving from the start, easing to a stop. */
export function progress(u: number): number {
  const t = Math.min(1, Math.max(0, u))
  return 1 - (1 - t) * (1 - t)
}

const along = (r: Ride, p: number, out: { x: number; z: number }) => {
  const ax = r.to.x - r.from.x
  const az = r.to.z - r.from.z
  const len = Math.hypot(ax, az) || 1
  // one S across the way, calming down towards the pier
  const off = r.sway * Math.sin(p * Math.PI * 2) * (1 - p)
  out.x = r.from.x + ax * p + (-az / len) * off
  out.z = r.from.z + az * p + (ax / len) * off
  return out
}

const smooth = (t: number) => t * t * (3 - 2 * t)

const a = { x: 0, z: 0 }
const b = { x: 0, z: 0 }
/** The boat at time `u` (0…1) of the ride. Writes into `out`. */
export function boatAt(r: Ride, u: number, out: BoatPose): BoatPose {
  const p = progress(u)
  along(r, p, out)
  // heading from the path's direction here (looked up a little ahead: no stall at the very end)
  along(r, Math.max(0, p - 0.01), a)
  along(r, Math.min(1, p + 0.01), b)
  out.heading = Math.atan2(b.x - a.x, b.z - a.z)
  return out
}

/**
 * Leaving at time `u` (0…1): the boat first turns round where it lies (the first `turn` share of the
 * time), then rows straight off from `r.from` to `r.to`, picking up speed. Writes into `out`.
 */
export function departAt(r: Ride, u: number, turn: number, out: BoatPose): BoatPose {
  const away = Math.atan2(r.to.x - r.from.x, r.to.z - r.from.z)
  const t = Math.min(1, Math.max(0, u))
  if (t < turn) {
    // from facing the shore (away + 180°) round to facing the sea
    const k = smooth(t / turn)
    out.x = r.from.x
    out.z = r.from.z
    out.heading = away + Math.PI * (1 - k)
    return out
  }
  const k = turn < 1 ? (t - turn) / (1 - turn) : 1
  const p = k * k
  out.x = r.from.x + (r.to.x - r.from.x) * p
  out.z = r.from.z + (r.to.z - r.from.z) * p
  out.heading = away
  return out
}

/** Sample the traveled path so the wake remains spaced as the boat slows down. */
export function boatWake(emit: (x: number, z: number, heading: number, speed: number) => void) {
  let previousX = 0
  let previousZ = 0
  let started = false
  let remainder = 0
  return {
    reset() {
      started = false
      remainder = 0
    },
    advance(p: BoatPose, dt: number, spacing: number) {
      if (!started) {
        previousX = p.x
        previousZ = p.z
        started = true
        return
      }
      if (dt <= 0) return
      const dx = p.x - previousX
      const dz = p.z - previousZ
      const length = Math.hypot(dx, dz)
      const first = spacing - (remainder % spacing)
      if (length >= first) {
        const count = Math.floor((length - first) / spacing) + 1
        const heading = Math.atan2(dx, dz)
        const speed = length / dt
        // A very fast boat or a dropped frame can cross many samples. Keep the newest four.
        for (let i = Math.max(0, count - 4); i < count; i++) {
          const t = (first + i * spacing) / length
          emit(previousX + dx * t, previousZ + dz * t, heading, speed)
        }
      }
      remainder = (remainder + length) % spacing
      previousX = p.x
      previousZ = p.z
    },
  }
}

/** One key of the camera's way: offsets from the usual view at a moment of the ride. */
export interface ShotKey {
  /** Moment of the ride (0…1). */
  at: number
  /** Degrees turned from the usual view, and lowered from its pitch. */
  yaw: number
  pitch: number
  /** Zoom as a share of the player's zoom (below 1 = wider). */
  zoom: number
  /** What it looks at: 0 = the landing, 1 = the boat. */
  focus: number
}

export interface ShotPose {
  yaw: number
  pitch: number
  zoom: number
  focus: number
}

/** The shot at time `u`: keys eased into each other (keys sorted by `at`). Writes into `out`. */
export function shotAt(keys: readonly ShotKey[], u: number, out: ShotPose): ShotPose {
  const n = keys.length
  if (!n) {
    out.yaw = out.pitch = 0
    out.zoom = out.focus = 1
    return out
  }
  let i = 0
  while (i < n - 1 && keys[i + 1]!.at <= u) i++
  const k0 = keys[i]!
  const k1 = keys[Math.min(n - 1, i + 1)]!
  const span = k1.at - k0.at
  const t = span > 0 ? smooth(Math.min(1, Math.max(0, (u - k0.at) / span))) : 1
  out.yaw = k0.yaw + (k1.yaw - k0.yaw) * t
  out.pitch = k0.pitch + (k1.pitch - k0.pitch) * t
  // zoom eases on a log scale: wide-to-close feels even
  out.zoom = k0.zoom * Math.pow(k1.zoom / k0.zoom, t)
  out.focus = k0.focus + (k1.focus - k0.focus) * t
  return out
}

/** The camera quarter (0…3) whose view looks most nearly along `heading` (the boat's way in). */
export function quarterFacing(heading: number): number {
  // the camera at yaw Y looks along -(sin Y, cos Y): looking along the heading means Y = heading + 180°
  const yaw = (heading * 180) / Math.PI + 180
  return (((Math.round((yaw - 45) / 90) % 4) + 4) % 4) as number
}

/** Quarter turns from the view `now` to the view `want` (0…3 each): −1, 0, 1 or 2, the short way round. */
export function quarterTurn(now: number, want: number): number {
  const d = (((want - now) % 4) + 4) % 4
  return d === 3 ? -1 : d
}
