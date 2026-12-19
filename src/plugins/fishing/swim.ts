/**
 * Organic fish swimming steering and running-player scare helpers (HEY-118 / HEY-98 / HEY-99).
 * Pure, allocation-free math reused by `src/plugins/fishing/index.ts`.
 */

export const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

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
  isWater: (cellX: number, cellZ: number) => boolean,
  dt: number,
  out: SwimStep = { dist: 0, tailSwish: 0 },
): SwimStep {
  const dx = tx - body.x
  const dz = tz - body.z
  const dist = Math.hypot(dx, dz)
  const turnRate = opts.turnRate ?? 3.2
  const swayAmp = opts.direct ? 0 : (opts.swayAmp ?? 0.22)
  const swayFreq = opts.swayFreq ?? 3.6

  body.phase += dt * (swayFreq + body.speed * 2.2)
  const tailSwish = Math.sin(body.phase)
  out.tailSwish = tailSwish

  if (dist < 1e-3) {
    body.speed = Math.max(0, body.speed - dt * 2.5)
    out.dist = 0
    return out
  }

  const desired = Math.atan2(dx, dz) + (dist > 0.45 ? tailSwish * swayAmp : 0)
  const delta = wrapAngle(desired - body.heading)
  const maxTurn = turnRate * dt
  body.heading = wrapAngle(body.heading + Math.max(-maxTurn, Math.min(maxTurn, delta)))

  // Slow gently through sharp turns and accelerate smoothly along straights.
  const turnFactor = Math.max(0.28, 1 - Math.abs(delta) / Math.PI)
  const targetSpeed = opts.maxSpeed * turnFactor
  body.speed += (targetSpeed - body.speed) * Math.min(1, dt * 4.5)

  const step = Math.min(dist, body.speed * dt)
  const nx = body.x + Math.sin(body.heading) * step
  const nz = body.z + Math.cos(body.heading) * step

  if (isWater(Math.floor(nx), Math.floor(nz))) {
    body.x = nx
    body.z = nz
  } else {
    // Gently steer away from the shoreline rather than clipping into land.
    body.heading = wrapAngle(body.heading + (delta >= 0 ? 1 : -1) * Math.min(0.9, turnRate * dt * 1.6))
    body.speed *= 0.4
  }

  out.dist = Math.hypot(tx - body.x, tz - body.z)
  return out
}

/**
 * Whether a fish can swim straight from (x0, z0) to (x1, z1) without leaving the water: the steering above
 * goes straight for its target and stops at a bank, so a fish across land never arrives.
 */
export function clearSwimLine(x0: number, z0: number, x1: number, z1: number, isWater: (cellX: number, cellZ: number) => boolean, step = 0.25): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / step))
  for (let i = 0; i <= n; i++) {
    const k = i / n
    if (!isWater(Math.floor(x0 + (x1 - x0) * k), Math.floor(z0 + (z1 - z0) * k))) return false
  }
  return true
}

/**
 * Find a valid water destination when a fish flees away from a running player or cancelled cast.
 * Fan-searches around `awayHeading` so fleeing fish always stay inside valid water space.
 */
export function pickWaterFleeTarget(
  x: number,
  z: number,
  awayHeading: number,
  distance: number,
  isWater: (cellX: number, cellZ: number) => boolean,
): { x: number; z: number; heading: number } {
  const offsets = [0, 0.35, -0.35, 0.75, -0.75, 1.2, -1.2, 1.65, -1.65, Math.PI]
  for (const off of offsets) {
    const h = wrapAngle(awayHeading + off)
    let bestStep = 0
    for (let s = 1; s <= distance; s += 1) {
      const cx = Math.floor(x + Math.sin(h) * s)
      const cz = Math.floor(z + Math.cos(h) * s)
      if (!isWater(cx, cz)) break
      bestStep = s
    }
    if (bestStep >= 2) {
      return { x: x + Math.sin(h) * bestStep, z: z + Math.cos(h) * bestStep, heading: h }
    }
  }
  return { x, z, heading: awayHeading }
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
