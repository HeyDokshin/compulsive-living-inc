/**
 * How a fish goes round in its tank (pure, tested in tests/plugins/museum/swim.test.ts): along an oval about its own cells,
 * at an even pace, so it turns gently at the ends; the oval is drawn in until no part of it, nose or tail, comes near the
 * glass. It never leaves the water and never stops short.
 */
import type { Box } from './forms'

export interface FishSize {
  long: number
  high: number
  wide: number
}

/** The road of one fish. */
export interface Lane {
  x: number
  z: number
  /** How far it goes to either side of there along x and z. */
  a: number
  b: number
  /** The height of its belly, and how far it rises and sinks. */
  y: number
  bob: number
  /** Blocks a second, one way round or the other. */
  pace: number
  phase: number
}

/** Where a fish is; kept by its owner and written over. */
export interface Swimmer {
  /** How far round its oval it has come (radians), and the beat of its tail. */
  at: number
  beat: number
  x: number
  y: number
  z: number
  /** The way its nose points (radians round y, 0: +x), and how it bends to that side. */
  yaw: number
  bend: number
}

const ROUND = 48
/** The gap it keeps from the glass, the bed and the surface (blocks). */
export const GAP = 0.05

/** Does the oval keep a fish this long and wide inside, however it is turned on it? */
function fits(lane: Pick<Lane, 'x' | 'z' | 'a' | 'b'>, { long, wide }: FishSize, box: Box): boolean {
  const [h, w] = [long / 2, wide / 2]
  for (let i = 0; i < ROUND; i++) {
    const t = (i / ROUND) * 2 * Math.PI
    const [dx, dz] = [-lane.a * Math.sin(t), lane.b * Math.cos(t)]
    const l = Math.hypot(dx, dz) || 1
    const ex = (Math.abs(dx) * h + Math.abs(dz) * w) / l + GAP
    const ez = (Math.abs(dz) * h + Math.abs(dx) * w) / l + GAP
    const x = lane.x + lane.a * Math.cos(t)
    const z = lane.z + lane.b * Math.sin(t)
    if (x - ex < box.x0 || x + ex > box.x1 || z - ez < box.z0 || z + ez > box.z1) return false
  }
  return true
}

/** The tightest turn there is room left for (blocks), and the quickest a fish turns (radians a second). */
const TIGHT = 0.1
const TURN = 2.8

/** The biggest share of its size at which a fish can turn round in this water. */
export function shareThatFits({ long, high, wide }: FishSize, box: Box): number {
  const across = Math.min(box.x1 - box.x0, box.z1 - box.z0) / 2 - GAP
  // (halfway through a turn it lies cornerwise, and that is when it needs the most room)
  return Math.min(1, (across * 0.96) / (long / 2), (box.y1 - box.y0 - 3 * GAP) / high, ((across * 0.98 * Math.SQRT2 - TIGHT) * 2) / (long + wide))
}

export interface LaneWish {
  /** The middle of its own cells. */
  x: number
  z: number
  /** How far it likes to go to either side (blocks). */
  roam: number
  /** How high in the water it keeps: 0 at the bed … 1 at the surface. */
  level: number
  pace: number
  phase: number
}

/** So many sizes of oval are tried each way. */
const TRIES = 14

export function laneFor(wish: LaneWish, size: FishSize, box: Box): Lane {
  const alongX = box.x1 - box.x0 >= box.z1 - box.z0
  const middle = { x: (box.x0 + box.x1) / 2, z: (box.z0 + box.z1) / 2 }
  const lane: Lane = { ...middle, a: TIGHT, b: TIGHT, y: 0, bob: 0, pace: wish.pace, phase: wish.phase }
  // the biggest oval that keeps it off the glass, its ends no sharper than it can turn
  const sharp = Math.min(TIGHT, Math.abs(wish.pace) / TURN)
  const [mostA, mostB] = [(box.x1 - box.x0) / 2, (box.z1 - box.z0) / 2].map((half, i) => (alongX === !i ? Math.min(half, wish.roam) : half)) as [number, number]
  const within = (v: number, lo: number, hi: number, half: number) => (hi - lo < 2 * half ? (lo + hi) / 2 : Math.min(Math.max(v, lo + half), hi - half))
  const side = size.long / 2 + GAP
  let best = 0
  for (let i = 1; i <= TRIES; i++)
    for (let k = 1; k <= TRIES; k++) {
      const [a, b] = [(mostA * i) / TRIES, (mostB * k) / TRIES]
      if (a + b <= best || (b * b) / a < sharp || (a * a) / b < sharp) continue
      const own = { a, b, x: within(wish.x, box.x0, box.x1, a + side), z: within(wish.z, box.z0, box.z1, b + side) }
      if (!fits(own, size, box)) continue
      best = a + b
      Object.assign(lane, own)
    }
  const [low, top] = [box.y0 + GAP, box.y1 - GAP - size.high]
  lane.bob = Math.min(0.05, Math.max(0, (top - low) / 4))
  lane.y = low + lane.bob + Math.max(0, top - low - 2 * lane.bob) * wish.level
  return lane
}

const TWO_PI = 2 * Math.PI

/** Another `dt` seconds along its road. `way`: 1 or −1, round which way. */
export function swim(s: Swimmer, lane: Lane, long: number, dt: number, time: number): void {
  const way = lane.pace < 0 ? -1 : 1
  // it glides and pushes on again
  const pace = Math.abs(lane.pace) * (0.78 + 0.22 * Math.sin(time * 0.7 + lane.phase * 3))
  const [sin, cos] = [Math.sin(s.at), Math.cos(s.at)]
  const road = Math.max(0.02, Math.hypot(lane.a * sin, lane.b * cos))
  s.at = (s.at + (way * pace * dt) / road + TWO_PI) % TWO_PI
  const [ds, dc] = [Math.sin(s.at), Math.cos(s.at)]
  const dx = -lane.a * ds * way
  const dz = lane.b * dc * way
  s.x = lane.x + lane.a * dc
  s.z = lane.z + lane.b * ds
  s.y = lane.y + lane.bob * Math.sin(time * 0.5 + lane.phase * 5)
  s.yaw = Math.atan2(-dz, dx)
  // how sharply the road turns here, for a fish this long
  const curve = (lane.a * lane.b) / Math.max(1e-4, Math.hypot(dx, dz) ** 3)
  s.bend = -way * Math.min(0.32, curve * long * 0.35)
  s.beat = (s.beat + dt * (2.2 + (pace / Math.max(0.2, long)) * 9)) % (TWO_PI * 64)
}
