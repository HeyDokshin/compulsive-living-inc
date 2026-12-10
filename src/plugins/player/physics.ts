/**
 * Character movement against the voxel world (pure, testable).
 * Cozy-game rules: climb up to `step` blocks automatically, never walk off a ledge higher than
 * `maxDrop`, and don't walk into water when `waterBlocks` is on.
 */

import { ringSearch } from '@sdk'

export interface Body {
  x: number
  y: number
  z: number
  vy: number
  grounded: boolean
}

export interface BodyShape {
  /** Half width of the square footprint. */
  radius: number
  height: number
}

export interface MoveRules {
  step: number
  maxDrop: number
  gravity: number
  waterBlocks: boolean
}

export interface WorldQuery {
  solid(x: number, y: number, z: number): boolean
  liquid(x: number, y: number, z: number): boolean
}

const EPS = 1e-4

/** Does the box at (x, y, z) overlap any solid cell? */
export function boxHits(q: WorldQuery, s: BodyShape, x: number, y: number, z: number): boolean {
  const x0 = Math.floor(x - s.radius + EPS)
  const x1 = Math.floor(x + s.radius - EPS)
  const z0 = Math.floor(z - s.radius + EPS)
  const z1 = Math.floor(z + s.radius - EPS)
  const y0 = Math.floor(y + EPS)
  const y1 = Math.floor(y + s.height - EPS)
  for (let cy = y0; cy <= y1; cy++) {
    for (let cz = z0; cz <= z1; cz++) {
      for (let cx = x0; cx <= x1; cx++) if (q.solid(cx, cy, cz)) return true
    }
  }
  return false
}

/** Top of the first solid or liquid cell under (x, z) at or below `y`, looking at most `depth` cells down. */
export function groundBelow(q: WorldQuery, x: number, y: number, z: number, depth: number): { y: number; liquid: boolean } | null {
  const cx = Math.floor(x)
  const cz = Math.floor(z)
  const start = Math.floor(y + EPS) - 1
  for (let cy = start; cy >= Math.max(0, start - depth); cy--) {
    if (q.solid(cx, cy, cz)) return { y: cy + 1, liquid: false }
    if (q.liquid(cx, cy, cz)) return { y: cy + 1, liquid: true }
  }
  return null
}

/** Highest support under the whole footprint (what the body actually rests on). */
export function groundUnderBox(q: WorldQuery, s: BodyShape, x: number, y: number, z: number, depth: number): number | null {
  let best: number | null = null
  const x0 = Math.floor(x - s.radius + EPS)
  const x1 = Math.floor(x + s.radius - EPS)
  const z0 = Math.floor(z - s.radius + EPS)
  const z1 = Math.floor(z + s.radius - EPS)
  for (let cz = z0; cz <= z1; cz++) {
    for (let cx = x0; cx <= x1; cx++) {
      const g = groundBelow(q, cx + 0.5, y, cz + 0.5, depth)
      if (g && (best === null || g.y > best)) best = g.y
    }
  }
  return best
}

/**
 * Ease the body out of something round (radius `gap` from (x, z) to the body's middle): at most `most`
 * blocks at once, sliding along what is in the way. Nothing happens further off.
 */
export function easeOut(b: Body, s: BodyShape, q: WorldQuery, x: number, z: number, gap: number, most: number): void {
  let dx = b.x - x
  let dz = b.z - z
  const d = Math.hypot(dx, dz)
  if (d >= gap) return
  if (d < 1e-3) ((dx = 1), (dz = 0))
  else ((dx /= d), (dz /= d))
  const by = Math.min(most, gap - d)
  if (!boxHits(q, s, b.x + dx * by, b.y, b.z)) b.x += dx * by
  if (!boxHits(q, s, b.x, b.y, b.z + dz * by)) b.z += dz * by
}

/** Could the body stand at this spot without dropping too far or wading into water? */
export function canStand(q: WorldQuery, r: MoveRules, x: number, y: number, z: number): boolean {
  const g = groundBelow(q, x, y, z, r.maxDrop + 1)
  if (!g) return false
  if (g.liquid && r.waterBlocks) return false
  return y - g.y <= r.maxDrop + EPS
}

/** Directions tried around a stuck body, evenly around the circle. */
const UNSTICK_DIRS = 16

/**
 * A body found inside something solid (a thing set down on it, a tree grown there, a scene that put it
 * there) can't walk out: every step starts inside. Move it to the nearest free spot it can stand on,
 * looking around in rings `step` apart up to `range` away (feet level or up to `r.step` higher).
 * Returns false (and leaves `b` alone) when it isn't stuck or no free spot is that close.
 */
export function unstick(b: Body, s: BodyShape, r: MoveRules, q: WorldQuery, range: number, step: number): boolean {
  if (!boxHits(q, s, b.x, b.y, b.z)) return false
  const floorY = Math.floor(b.y + EPS)
  for (let d = step; d <= range + EPS; d += step) {
    for (let i = 0; i < UNSTICK_DIRS; i++) {
      const a = (i / UNSTICK_DIRS) * Math.PI * 2
      const x = b.x + Math.cos(a) * d
      const z = b.z + Math.sin(a) * d
      for (let k = 0; k <= Math.ceil(r.step); k++) {
        const y = k === 0 ? b.y : floorY + k
        if (boxHits(q, s, x, y, z) || !canStand(q, r, x, y, z)) continue
        b.x = x
        b.y = y
        b.z = z
        b.vy = 0
        return true
      }
    }
  }
  return false
}

/**
 * The nearest cell's middle the body can stand on and walk away from, in square rings around it, up
 * to `range` cells away: the last resort for a body stuck too deep to step out (`unstick`). `feet`
 * says where one stands in a column; a negative height — nowhere.
 */
export function nearestStand(b: Body, s: BodyShape, r: MoveRules, q: WorldQuery, range: number, feet: (x: number, z: number) => number): boolean {
  const free = (x: number, z: number): number => {
    const y = feet(x, z)
    return y > 0 && !boxHits(q, s, x + 0.5, y, z + 0.5) && canStand(q, r, x + 0.5, y, z + 0.5) ? y : -1
  }
  const c = ringSearch(Math.floor(b.x), Math.floor(b.z), 0, range, (x, z) => {
    const y = free(x, z)
    if (y < 0) return false
    for (let i = 0; i < 4; i++) {
      const n = free(x + (i === 0 ? 1 : i === 1 ? -1 : 0), z + (i === 2 ? 1 : i === 3 ? -1 : 0))
      if (n >= 0 && Math.abs(n - y) <= r.step) return true
    }
    return false
  })
  if (!c) return false
  b.x = c.x + 0.5
  b.y = feet(c.x, c.z)
  b.z = c.z + 0.5
  b.vy = 0
  return true
}

/** Single-axis horizontal step with auto-step onto higher blocks. Zero allocations. */
function stepAxis(b: Body, s: BodyShape, r: MoveRules, q: WorldQuery, dx: number, dz: number): void {
  const nx = b.x + dx
  const nz = b.z + dz
  if (!boxHits(q, s, nx, b.y, nz) && (!b.grounded || canStand(q, r, nx, b.y, nz))) {
    b.x = nx
    b.z = nz
    return
  }
  if (!b.grounded) return
  // Auto-step onto a higher block.
  for (let k = 1; k <= Math.ceil(r.step); k++) {
    const ny = Math.floor(b.y + EPS) + k
    if (ny - b.y > r.step + EPS) break
    if (!boxHits(q, s, b.x, ny, b.z) && !boxHits(q, s, nx, ny, nz) && canStand(q, r, nx, ny, nz)) {
      b.x = nx
      b.z = nz
      b.y = ny
      return
    }
  }
}

/** Move by (dx, dz) this tick with sliding, auto-step and gravity. Mutates `b`. */
export function moveBody(b: Body, s: BodyShape, r: MoveRules, q: WorldQuery, dx: number, dz: number, dt: number): void {
  if (dx) stepAxis(b, s, r, q, dx, 0)
  if (dz) stepAxis(b, s, r, q, 0, dz)

  b.vy -= r.gravity * dt
  const ny = b.y + b.vy * dt
  const g = groundUnderBox(q, s, b.x, b.y, b.z, 256)
  if (b.vy <= 0 && g !== null && ny <= g) {
    b.y = g
    b.vy = 0
    b.grounded = true
  } else {
    b.y = ny
    b.grounded = false
  }
}

export type Gait = 'sneak' | 'walk' | 'run'

/** Speeds a little over a gait's own still count as that gait (easing in and out of it). */
const GAIT_MARGIN = 1.1

/** Which gait a horizontal speed looks like: creeping (and standing) is `sneak`. */
export function gaitOf(speed: number, sneakSpeed: number, walkSpeed: number): Gait {
  if (speed <= sneakSpeed * GAIT_MARGIN) return 'sneak'
  return speed <= walkSpeed * GAIT_MARGIN ? 'walk' : 'run'
}

export interface Velocity {
  vx: number
  vz: number
}

export interface SteerRules {
  /** How quickly speed rises towards the wanted one (1/s). */
  acceleration: number
  /** How quickly it falls (1/s): letting go, slowing down to arrive. */
  deceleration: number
  /** How fast the heading may turn (rad/s): new directions are arcs, not stops. */
  turnRate: number
}

/**
 * Bend the velocity towards the wanted one (tx, tz). Speed eases in and out on its own; the heading
 * turns at most `turnRate` per second, and while it still points away from where one wants to go
 * (a U-turn) the speed drops, so turning back is tight instead of a wide loop. Mutates `v`.
 */
export function steer(v: Velocity, tx: number, tz: number, r: SteerRules, dt: number): void {
  const s = Math.hypot(v.vx, v.vz)
  const want = Math.hypot(tx, tz)
  let ns = s + (want - s) * Math.min(1, (want > s ? r.acceleration : r.deceleration) * dt)
  if (ns < 1e-3) {
    v.vx = v.vz = 0
    return
  }
  if (want < 1e-6 || s < 1e-3) {
    // stopping keeps the heading; starting takes the wanted one at once
    const k = want < 1e-6 ? ns / s : ns / want
    v.vx = (want < 1e-6 ? v.vx : tx) * k
    v.vz = (want < 1e-6 ? v.vz : tz) * k
    return
  }
  const a = Math.atan2(v.vx, v.vz)
  let diff = Math.atan2(Math.sin(Math.atan2(tx, tz) - a), Math.cos(Math.atan2(tx, tz) - a))
  const max = r.turnRate * dt
  const left = Math.abs(diff) - max
  if (left > 0) diff = Math.sign(diff) * max
  // still facing more than sideways away: brake while turning
  if (left > Math.PI / 2) ns = Math.min(ns, s * (1 - Math.min(1, r.deceleration * dt)))
  const h = a + diff
  v.vx = Math.sin(h) * ns
  v.vz = Math.cos(h) * ns
}
