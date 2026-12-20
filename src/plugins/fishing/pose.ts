import { wrapAngle } from './swim'

export type Activity = 'swim' | 'approach' | 'nibble' | 'flee'
type Water = (x: number, z: number) => boolean
type Point = { x: number; y: number; z: number }
type Body = Point & { heading: number; len: number; state: Activity; inWater: Water; fade: number; speed: number; rest: number; bump: number }
const fan = [0, 0.22, -0.22, 0.48, -0.48, 0.8, -0.8, 1.15, -1.15, Math.PI / 2, -Math.PI / 2, Math.PI]
const samples = [-0.5, 0.5, -0.25, 0.25]
const wet = (water: Water, x: number, z: number) => water(Math.floor(x), Math.floor(z))

function fits(water: Water, x: number, z: number, dx: number, dz: number) {
  if (!wet(water, x, z)) return false
  for (const a of samples) if (!wet(water, x + a * dx, z + a * dz)) return false
  return true
}

// Anchor the nose while feeding. Otherwise slide along the spine before
// changing yaw. Never move the simulation, reroll a fish or shorten its body.
export function fitSpine(out: Point & { yaw: number }, water: Water, x: number, z: number, heading: number, length: number, feeding: boolean, gap: number) {
  for (const offset of fan) {
    const yaw = heading + offset,
      dx = Math.sin(yaw),
      dz = Math.cos(yaw)
    const tries = feeding ? 2 : 7
    for (let i = 0; i < tries; i++) {
      const shift = feeding ? -(length / 2 + (i === 0 ? gap : 0)) : (Math.ceil(i / 2) * (i % 2 ? 1 : -1) * length) / 6
      const cx = x + dx * shift,
        cz = z + dz * shift
      if (fits(water, cx, cz, dx * length, dz * length)) {
        // A coarse probe finds the safe interval. Refine its near edge rather
        // than stepping a sixth of a body length whenever the bank is crossed.
        let safe = shift
        if (i !== 0) {
          let blocked = feeding ? -length / 2 - gap : shift - (Math.sign(shift) * length) / 6
          for (let j = 0; j < 6; j++) {
            const mid = (safe + blocked) * 0.5
            if (fits(water, x + dx * mid, z + dz * mid, dx * length, dz * length)) safe = mid
            else blocked = mid
          }
        }
        let fitted = yaw
        if (offset !== 0) {
          let blocked = heading
          for (let j = 0; j < 6; j++) {
            const mid = (fitted + blocked) * 0.5
            const sx = Math.sin(mid),
              sz = Math.cos(mid)
            if (fits(water, x + sx * safe, z + sz * safe, sx * length, sz * length)) fitted = mid
            else blocked = mid
          }
        }
        out.x = x + Math.sin(fitted) * safe
        out.z = z + Math.cos(fitted) * safe
        out.yaw = fitted
        return true
      }
    }
  }
  // An isolated single cell may be shorter than the fish, even diagonally.
  out.x = x - (feeding ? (Math.sin(heading) * length) / 2 : 0)
  out.z = z - (feeding ? (Math.cos(heading) * length) / 2 : 0)
  out.yaw = heading
  return false
}

const profiles: Record<string, readonly [number, number, number]> = {
  // cadence, stroke amplitude, centre height above the bed in a one-cell pool
  koi: [0.78, 0.88, 0.5],
  crucian: [1.2, 0.8, 0.53],
  pike: [0.68, 1.1, 0.46],
  eel: [0.88, 1.12, 0.31],
  loach: [1.2, 0.95, 0.29],
  jade_loach: [1.2, 0.95, 0.29],
  flounder: [0.65, 0.55, 0.18],
  fog_flounder: [0.65, 0.55, 0.18],
  ray: [0.72, 1, 0.32],
  seahorse: [1.55, 0.55, 0.48],
  pufferfish: [1.25, 0.58, 0.48],
  octopus: [0.82, 1.1, 0.35],
  squid: [1.15, 1, 0.41],
}
const normal = [1, 1, 0.52] as const
export function newPose(id: string, phase: number, heading: number) {
  const [rate, strength, level] = profiles[id.split(':')[1] ?? ''] ?? normal
  return {
    x: 0,
    y: 0,
    z: 0,
    yaw: heading,
    roll: 0,
    phase,
    rate,
    strength,
    level,
    power: 0,
    depth: 0,
    ready: false,
    frequency: 0,
    bend: 0,
    drift: phase,
    feedingTime: 0,
    entryX: 0,
    entryZ: 0,
  }
}

const clamp = (v: number, limit: number) => Math.max(-limit, Math.min(limit, v))
const ease = (x: number) => {
  const t = Math.max(0, Math.min(1, x))
  return t * t * (3 - 2 * t)
}
const follow = (old: number, target: number, dt: number, tau: number) => old + (target - old) * -Math.expm1(-dt / tau)

export function poseFish(p: ReturnType<typeof newPose>, f: Body, height: number, dt: number, bob?: Point, bit = false, untilTouch = Infinity) {
  if (p.ready && dt <= 0) return
  const feeding = f.state === 'nibble' && !!bob
  const fleeing = f.state === 'flee'
  const idle = f.state === 'swim' && f.rest > 0
  const speed = idle || feeding ? 0 : Math.min(f.speed, 1.6)
  const turn = wrapAngle(f.heading - p.yaw)
  const turnStep = clamp(follow(0, turn, dt, fleeing ? 0.078 : 0.115), dt * (fleeing ? 9 : 5))
  const yaw = p.ready ? p.yaw + turnStep : f.heading
  const oldYaw = p.yaw
  // Close the gap before the existing bite event. Ease back afterwards.
  const gap = bit ? 0 : Math.min(0.12, f.len * 0.22) * ease(1 - f.bump) * ease(untilTouch / 0.19)
  if (feeding) {
    if (p.feedingTime === 0) {
      p.entryX = p.x
      p.entryZ = p.z
    }
    p.feedingTime = p.ready && gap > 0 ? p.feedingTime + dt : 0.16
    const blend = ease(p.feedingTime / 0.16)
    const reach = f.len * 0.5 + gap
    const x = bob.x - Math.sin(yaw) * reach,
      z = bob.z - Math.cos(yaw) * reach
    if (blend < 1 && gap > 0) {
      fitSpine(p, f.inWater, p.entryX + (x - p.entryX) * blend, p.entryZ + (z - p.entryZ) * blend, yaw, f.len, false, 0)
    } else fitSpine(p, f.inWater, bob.x, bob.z, yaw, f.len, true, gap)
  } else {
    p.feedingTime = 0
    const lag = fleeing ? 0.036 : 0.065
    const x = p.ready ? follow(p.x, f.x, dt, lag) : f.x,
      z = p.ready ? follow(p.z, f.z, dt, lag) : f.z
    if (!fitSpine(p, f.inWater, x, z, yaw, f.len, false, 0)) fitSpine(p, f.inWater, f.x, f.z, yaw, f.len, false, 0)
  }
  const omega = p.rate * (fleeing ? 13 : feeding ? 3 : idle ? 1.75 : 4 + speed * 3)
  const tau = fleeing ? 0.055 : 0.16
  // Integrate the exponential speed change exactly so phase stays continuous at any FPS.
  if (!p.ready) p.frequency = omega
  const previous = p.frequency
  p.frequency = follow(previous, omega, dt, tau)
  p.phase += omega * dt + (previous - p.frequency) * tau
  p.drift += dt * (1.25 + 0.45 * p.rate + 0.28 * speed)
  const stroke = 0.72 + 0.28 * Math.cos(p.phase * 0.5)
  const force = p.strength * (fleeing ? 0.138 : feeding ? 0.018 + 0.035 * ease(f.bump) : idle ? 0.016 : (0.05 + speed * 0.055) * stroke)
  p.power = p.ready ? follow(p.power, force, dt, fleeing ? 0.035 : 0.09) : force
  const angular = p.ready && dt > 0 ? clamp(wrapAngle(p.yaw - oldYaw) / dt, 6) : 0
  p.bend = follow(p.bend, feeding ? 0 : angular * 0.021, dt, 0.105)
  p.roll = follow(p.roll, feeding ? 0 : angular * 0.023, dt, 0.13)
  const bed = f.y - 0.66,
    half = height * 0.5
  const low = bed + 0.075 + half,
    high = bed + 0.74 - half
  const swim = bed + p.level + 0.016 * Math.sin(p.drift) - 0.19 * (1 - f.fade)
  const target = feeding ? Math.min(bob.y - 0.08, bed + 0.6) - gap * 0.55 : swim
  p.y = Math.max(low, Math.min(high, p.ready ? follow(p.y, target, dt, feeding ? 0.055 : 0.17) : target))
  p.depth = Math.max(0, bed + 0.82 - p.y)
  p.ready = true
}
