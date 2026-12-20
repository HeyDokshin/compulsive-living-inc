/**
 * Organic fish swimming steering and running-player scare helpers (HEY-118 / HEY-98 / HEY-99).
 * Pure, allocation-free math reused by `src/plugins/fishing/index.ts`.
 */

export type Wet = (cellX: number, cellZ: number, x?: number, z?: number) => boolean
export const wetAt = (water: Wet, x: number, z: number) => water(Math.floor(x), Math.floor(z), x, z)

export const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

const detours = [0.45, -0.45, 0.85, -0.85, 1.2, -1.2, Math.PI / 2, -Math.PI / 2, 2, -2, Math.PI]
export interface SwimBody {
  x: number
  z: number
  heading: number
  /** Current forward speed (blocks/s). */
  speed: number
  /** Continuous propulsion phase (radians) for subtle body/tail undulation. */
  phase: number
}

export interface OrganicSwimOpts {
  maxSpeed: number
  /** Angular turn rate (rad/s). */
  turnRate?: number
  /** Lateral sinusoidal sway amplitude (rad) applied to heading during cruising. */
  swayAmp?: number
  /** Tail-swish frequency multiplier. */
  swayFreq?: number
  /** When true, bypasses cruising sway (used during direct approach/flee). */
  direct?: boolean
}

/** One swimming step's result: distance still to go and the tail's swish (-1..1). */
export interface SwimStep {
  dist: number
  tailSwish: number
}

/**
 * Advance a fish one step along a smooth, curved, shoreline-safe swimming path.
 * Never steps into a non-water cell when `isWater` returns false. Writes into `out` (reused per frame) and returns it.
 */
export function stepOrganicSwim(
  body: SwimBody,
  tx: number,
  tz: number,
  opts: OrganicSwimOpts,
  isWater: Wet,
  dt: number,
  out: SwimStep = { dist: 0, tailSwish: 0 },
): SwimStep {
  const dx = tx - body.x
  const dz = tz - body.z
  const dist = Math.hypot(dx, dz)
  const turnRate = opts.turnRate ?? 3.2
  const swayAmp = opts.direct ? 0 : (opts.swayAmp ?? 0.14)
  const swayFreq = opts.swayFreq ?? 3.6

  body.phase += dt * (swayFreq + body.speed * 2.2)
  const tailSwish = Math.sin(body.phase)
  out.tailSwish = tailSwish

  if (dist < 1e-3) {
    body.speed = Math.max(0, body.speed - dt * 2.5)
    out.dist = 0
    return out
  }

  let desired = Math.atan2(dx, dz) + (dist > 0.45 ? tailSwish * swayAmp : 0)
  // Turn into the open side before a bank pins the swimmer against a corner.
  const probe = Math.min(dist, 0.32 + body.speed * 0.19)
  if (!clearSwimLine(body.x, body.z, body.x + Math.sin(desired) * probe, body.z + Math.cos(desired) * probe, isWater, 0.1)) {
    for (const offset of detours) {
      const h = desired + offset
      if (clearSwimLine(body.x, body.z, body.x + Math.sin(h) * probe, body.z + Math.cos(h) * probe, isWater, 0.1)) {
        desired = h
        break
      }
    }
  }
  const delta = wrapAngle(desired - body.heading)
  const maxTurn = turnRate * dt
  body.heading = wrapAngle(body.heading + Math.max(-maxTurn, Math.min(maxTurn, delta)))

  // Slow gently through sharp turns and accelerate smoothly along straights.
  // A startled fish propels itself through the turn instead of pivoting at rest.
  const turnFactor = Math.max(opts.direct ? 0.62 : 0.28, 1 - Math.abs(delta) / Math.PI)
  const brake = opts.direct ? 1 : Math.min(1, Math.sqrt(dist / 0.58))
  const targetSpeed = opts.maxSpeed * turnFactor * brake
  body.speed += (targetSpeed - body.speed) * -Math.expm1(-dt * (opts.direct ? 9 : 4.5))

  const step = Math.min(dist, body.speed * dt)
  const nx = body.x + Math.sin(body.heading) * step
  const nz = body.z + Math.cos(body.heading) * step

  if (clearSwimLine(body.x, body.z, nx, nz, isWater, 0.12)) {
    body.x = nx
    body.z = nz
  } else {
    // Keep turning toward the selected opening while braking.
    body.speed *= 0.4
  }

  out.dist = Math.hypot(tx - body.x, tz - body.z)
  return out
}

/**
 * Whether a fish can swim straight from (x0, z0) to (x1, z1) without leaving the water: the steering above
 * goes straight for its target and stops at a bank, so a fish across land never arrives.
 */
export function clearSwimLine(x0: number, z0: number, x1: number, z1: number, isWater: Wet, step = 0.1): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / step))
  for (let i = 0; i <= n; i++) {
    const k = i / n
    if (!wetAt(isWater, x0 + (x1 - x0) * k, z0 + (z1 - z0) * k)) return false
  }
  return true
}

/**
 * Find a valid water destination when a fish flees away from a running player or cancelled cast.
 * Fan-searches around `awayHeading` so fleeing fish always stay inside valid water space.
 */
export function pickWaterFleeTarget(x: number, z: number, awayHeading: number, distance: number, isWater: Wet): { x: number; z: number; heading: number } {
  let longest = 0,
    fallback = awayHeading
  const offsets = [0, 0.35, -0.35, 0.75, -0.75, 1.2, -1.2, 1.65, -1.65, Math.PI]
  for (const off of offsets) {
    const h = wrapAngle(awayHeading + off)
    let bestStep = 0
    for (let i = 1; i <= distance * 10; i++) {
      const s = i / 10
      if (!wetAt(isWater, x + Math.sin(h) * s, z + Math.cos(h) * s)) break
      bestStep = s
    }
    if (bestStep > longest) {
      longest = bestStep
      fallback = h
    }
    if (bestStep >= 2) {
      return { x: x + Math.sin(h) * bestStep, z: z + Math.cos(h) * bestStep, heading: h }
    }
  }
  return { x: x + Math.sin(fallback) * longest, z: z + Math.cos(fallback) * longest, heading: fallback }
}

export interface ScareCheckOpts {
  /** Radius (blocks) within which a running player scares wildlife (default 2.0). */
  runRadius: number
  /** Radius (blocks) within which a walking player scares wildlife (default 0 = non-disruptive). */
  walkRadius?: number
}

/**
 * Speed-sensitive proximity scare check with hysteresis cooldown.
 * Running within `runRadius` triggers; walking/standing/sneaking outside `walkRadius` does not.
 */
export function shouldScareByPlayer(
  creatureX: number,
  creatureZ: number,
  playerX: number,
  playerZ: number,
  gait: string | undefined,
  opts: ScareCheckOpts,
  cooldownRemaining: number,
): boolean {
  if (cooldownRemaining > 0) return false
  const radius = gait === 'run' ? opts.runRadius : gait === 'walk' ? (opts.walkRadius ?? 0) : 0
  if (radius <= 0) return false
  return Math.hypot(creatureX - playerX, creatureZ - playerZ) <= radius
}

type Route = { x: number; z: number; dx: number; dz: number; length: number; arc: number; duration: number; elapsed: number }

// The approach bends most on entry and is tangent to the bait at the end.
const sweep = (u: number) => Math.sin(2 * Math.PI * u) * (1 - u) ** 2
export function approachRoute(f: SwimBody, x: number, z: number, len: number, speed: number, water: Wet): Route {
  const distance = Math.hypot(x - f.x, z - f.z)
  const dx = distance > 1e-5 ? (x - f.x) / distance : Math.sin(f.heading)
  const dz = distance > 1e-5 ? (z - f.z) / distance : Math.cos(f.heading)
  const standOff = len * 0.5 + Math.min(0.12, len * 0.22)
  // If the bobber lands over the body, the fish eases backwards into position.
  const length = distance < standOff && !clearSwimLine(f.x, f.z, x - dx * standOff, z - dz * standOff, water, 0.08) ? 0 : distance - standOff
  const side = Math.sin(f.heading) * dz - Math.cos(f.heading) * dx >= 0 ? 1 : -1
  const route = { x: f.x, z: f.z, dx, dz, length, arc: 0, duration: Math.max(0.16, (Math.abs(length) / speed) * 1.24), elapsed: 0 }
  if (length <= 0) return route
  // Sample both sides before committing. Narrow channels retain the straight lane.
  for (const scale of [1, -1, 0.5, -0.5]) {
    const arc = side * scale * Math.min(0.66, length * 0.21)
    let clear = true
    const steps = Math.max(12, Math.ceil(length * 10))
    for (let i = 1; i <= steps; i++) {
      const u = i / steps,
        b = arc * sweep(u)
      if (!wetAt(water, f.x + dx * u * length + dz * b, f.z + dz * u * length - dx * b)) {
        clear = false
        break
      }
    }
    if (clear) {
      route.arc = arc
      break
    }
  }
  return route
}

export function swimApproach(f: SwimBody, r: Route, water: Wet, dt: number) {
  if (dt <= 0) return false
  const heading = Math.atan2(r.dx, r.dz)
  const error = wrapAngle(heading - f.heading)
  // Turn before accelerating when a fish was facing away from the bait.
  const facing = Math.max(0, Math.cos(error))
  const elapsed = Math.min(r.duration, r.elapsed + dt * (0.1 + 0.9 * facing))
  const t = elapsed / r.duration
  const u = t * t * (3 - 2 * t)
  const b = r.arc * sweep(u)
  const x = r.x + r.dx * u * r.length + r.dz * b,
    z = r.z + r.dz * u * r.length - r.dx * b
  const tangent = 2 * Math.PI * Math.cos(2 * Math.PI * u) * (1 - u) ** 2 - 2 * (1 - u) * Math.sin(2 * Math.PI * u)
  const target = heading + Math.atan2(r.arc * tangent, Math.max(0.001, r.length))
  const turn = wrapAngle(target - f.heading)
  f.heading = wrapAngle(f.heading + Math.max(-dt * 3.6, Math.min(dt * 3.6, turn)))
  if (!clearSwimLine(f.x, f.z, x, z, water, 0.08)) {
    f.speed = 0
    return false
  }
  r.elapsed = elapsed
  f.speed = Math.hypot(x - f.x, z - f.z) / dt
  f.x = x
  f.z = z
  return t >= 1 && Math.abs(wrapAngle(heading - f.heading)) < 0.05
}
