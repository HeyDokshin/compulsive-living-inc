/**
 * What grows only in some places of a new island: ferns under the trees and at the foot of walls, mushrooms by trunks and
 * in a ring round the old tree, irises along still banks, cushions of moss on stone, beach grass on the dunes. Decided
 * per cell by a hash, as the rest of the meadow (`scatter.ts`, which asks for it cell by cell). Pure.
 */
import { Top, type MeadowGround } from './land'
import { hash, patch } from './noise'
import type { PlaceRules, Spot } from './places'
import { Kind, Took } from './scatter'

export type Push = (k: Kind, x: number, y: number, z: number, turn: number, size: number, tint: number) => void

export interface WildRules {
  density: number
  spots?: readonly Spot[]
  /** Mushrooms: how many of them there are at this time of the year (0…1). */
  mushrooms?: number
  withered?: number
}

const WAYS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const
/** Worn this much (0…1) the ground is a trail. */
const TRAIL = 0.2

/** How much of a spot a place gets: all of it near, none at its rim. */
const near = (s: Spot, x: number, z: number): number => {
  const d = Math.hypot(x + 0.5 - s.x, z + 0.5 - s.z) / Math.max(0.1, s.r)
  return d >= 1 ? 0 : Math.min(1, (1 - d) * 2.5)
}

/** `box`: the part of the cell things may stand on (x from, to, z from, to). */
export function growWild(g: MeadowGround, x: number, z: number, seed: number, r: WildRules, p: PlaceRules, box: readonly number[], push: Push): void {
  const { sizeX, sizeZ } = g
  const i = x + z * sizeX
  if (g.worn && g.worn[i]! / 255 >= TRAIL) return
  const top = g.top[i]!
  const y = g.land[i]!
  let { fern, iris, moss } = p
  let ring: Spot | null = null
  for (const s of r.spots ?? []) {
    const k = near(s, x, z)
    if (k <= 0) continue
    fern += s.fern * k
    iris += s.iris * k
    moss += s.moss * k
    if (s.ring) ring = s
  }
  if (!ring && !fern && !iris && !moss && !p.mushrooms && !p.marram) return
  // what is beside the cell: a wall, water, a trunk
  let wallX = 0
  let wallZ = 0
  let trunk = false
  let wetX = 0
  let wetZ = 0
  for (const [dx, dz] of WAYS) {
    const [nx, nz] = [x + dx, z + dz]
    if (nx < 0 || nz < 0 || nx >= sizeX || nz >= sizeZ) continue
    const j = nx + nz * sizeX
    if (g.top[j] === Top.Water) ((wetX += dx), (wetZ += dz))
    else if (g.land[j]! > y) ((wallX += dx), (wallZ += dz))
    if (g.blocked && g.blocked[j] === 1) trunk = true
  }
  const wall = wallX !== 0 || wallZ !== 0
  const at = (o: number, k: number) => box[o]! + (box[o + 1]! - box[o]!) * (0.12 + 0.76 * hash(x, z, k, seed))
  const turn = (k: number) => hash(x, z, k, seed) * Math.PI * 2
  const lies = patch(x * 0.19 + 71, z * 0.19 - 23, seed)
  const { density } = r

  if (top === Top.Sand) {
    // in clumps, with bare sand between them
    const want = p.marram * density * Math.max(0, lies * 2.6 - 0.75) * 2
    const n = Math.min(4, Math.floor(want) + (hash(x, z, 200, seed) < want % 1 ? 1 : 0))
    for (let k = 0; k < n; k++)
      push(Kind.Marram, at(0, 201 + k), y, at(2, 206 + k), turn(211 + k), 0.7 + 0.6 * hash(x, z, 216 + k, seed), hash(x, z, 221 + k, seed))
    return
  }
  const lawn = top === Top.Lawn
  if (!lawn && top !== Top.Bare) return
  // (pulled up with the grass, they come back with it)
  if (lawn && ((g.took?.[i] ?? 0) & Took.Grass || (g.grown?.[i] ?? 255) < 255)) return
  if (ring && r.mushrooms && lawn) ringOf(ring, x, z, y, seed, r.mushrooms, push)
  if (moss > 0) {
    // (thickest on bare stone, and in the damp under a wall)
    const chance = moss * density * (lawn ? 0.55 : 1.2) * (wall ? 2 : 1) * (0.5 + lies)
    const n = (hash(x, z, 230, seed) < chance ? 1 : 0) + (hash(x, z, 231, seed) < chance * 0.6 ? 1 : 0)
    for (let k = 0; k < n; k++)
      push(
        Kind.Moss,
        clampTo(box, 0, at(0, 232 + k) + wallX * 0.2),
        y,
        clampTo(box, 2, at(2, 235 + k) + wallZ * 0.2),
        turn(238 + k),
        0.65 + 0.75 * hash(x, z, 241 + k, seed),
        hash(x, z, 244 + k, seed),
      )
  }
  // (all the rest has its roots in earth)
  if (!lawn) return
  if (fern > 0) {
    const chance = fern * density * (wall ? 2.2 : trunk ? 1.7 : 1) * Math.max(0, lies * 2.4 - 0.45)
    const n = (hash(x, z, 250, seed) < chance ? 1 : 0) + (hash(x, z, 251, seed) < chance * 0.45 ? 1 : 0)
    for (let k = 0; k < n; k++)
      push(
        Kind.Fern,
        clampTo(box, 0, at(0, 252 + k) + wallX * 0.15),
        y,
        clampTo(box, 2, at(2, 255 + k) + wallZ * 0.15),
        turn(258 + k),
        0.7 + 0.6 * hash(x, z, 261 + k, seed),
        hash(x, z, 264 + k, seed),
      )
  }
  if (p.mushrooms && r.mushrooms && hash(x, z, 270, seed) < p.mushrooms * r.mushrooms * (trunk ? 4 : wall ? 2 : 1))
    push(Kind.Mushroom, at(0, 271), y, at(2, 272), turn(273), 0.75 + 0.6 * hash(x, z, 274, seed), patch(x * 0.09 + 11, z * 0.09, seed))
  // irises stand at the brink of the water, gone with the first snow
  if (iris > 0 && (wetX || wetZ) && r.withered === undefined) {
    const chance = iris * density * Math.max(0, lies * 2.2 - 0.3)
    const n = (hash(x, z, 280, seed) < chance ? 1 : 0) + (hash(x, z, 281, seed) < chance * 0.7 ? 1 : 0)
    const hue = patch(x * 0.05 + 200, z * 0.05 + 40, seed)
    for (let k = 0; k < n; k++)
      push(
        Kind.Iris,
        clampTo(box, 0, at(0, 282 + k) + wetX * 0.25),
        y,
        clampTo(box, 2, at(2, 285 + k) + wetZ * 0.25),
        turn(288 + k),
        0.8 + 0.4 * hash(x, z, 291 + k, seed),
        Math.min(0.999, hue * 0.8 + 0.2 * hash(x, z, 294 + k, seed)),
      )
  }
}

/** Mushrooms where the ring passes through the cell. */
function ringOf(s: Spot, x: number, z: number, y: number, seed: number, many: number, push: Push): void {
  const round = Math.round(s.ring * Math.PI * 2 * 1.7)
  for (let k = 0; k < round; k++) {
    if (hash(k, 7, 300, seed) > 0.4 + 0.6 * many) continue
    const a = ((k + (hash(k, 1, 301, seed) - 0.5) * 0.7) / round) * Math.PI * 2
    const r = s.ring + (hash(k, 2, 302, seed) - 0.5) * 0.35
    const [px, pz] = [s.x + 0.5 + Math.cos(a) * r, s.z + 0.5 + Math.sin(a) * r]
    if (Math.floor(px) !== x || Math.floor(pz) !== z) continue
    push(Kind.Mushroom, px, y, pz, hash(k, 3, 303, seed) * 6.283, 0.8 + 0.5 * hash(k, 4, 304, seed), 0.3 + 0.15 * hash(k, 5, 305, seed))
  }
}

const clampTo = (box: readonly number[], o: number, v: number) => Math.min(box[o + 1]!, Math.max(box[o]!, v))
