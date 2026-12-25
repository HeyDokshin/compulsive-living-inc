/**
 * The single leaves of a crown, seen close up: small bent leaves all over it, standing out like shingles, so that a
 * tree is made of leaves and its outline is leafy too. They grow evenly over the leafy surface, the same every time,
 * in an order that spreads any first part of them over the whole crown (fewer of them on a lower quality).
 * Pure: no three.js, tested in tests/engine/models/leaf-cards.test.ts.
 */

export interface CardRules {
  /** Leaves over the whole crown. */
  count: number
  /** Length of a leaf (voxels), and its width as a share of that. */
  size: number
  width: number
  /** How far it stands out of the crown (0: lies flat, 1: straight out). */
  stand: number
  /** How far it hangs its tip (0: any way along the surface, 1: all down). */
  droop: number
}

export interface CrownSurface {
  position: ArrayLike<number>
  normal: ArrayLike<number>
  uv: ArrayLike<number>
  /** See crown.ts. */
  crown: ArrayLike<number>
  index: ArrayLike<number>
}

export interface CardData {
  position: Float32Array<ArrayBuffer>
  normal: Float32Array<ArrayBuffer>
  uv: Float32Array<ArrayBuffer>
  crown: Uint8Array<ArrayBuffer>
  /** Where the leaf grows from. */
  root: Float32Array<ArrayBuffer>
  /** Across it, along it, and the leaf's own number (0…255 each). */
  leaf: Uint8Array<ArrayBuffer>
  index: Uint32Array<ArrayBuffer>
}

export const CARD_POINTS = 6
/** Corners of a leaf's triangles. */
export const CARD_CORNERS = 12
/** A leaf's outline: across (−1…1) and along (0…1) of its points. */
const OUTLINE = [0, 0, -1, 0.36, 1, 0.36, -0.7, 0.72, 0.7, 0.72, 0, 1] as const
const FACES = [0, 1, 2, 1, 3, 2, 3, 4, 2, 3, 5, 4] as const
/** Only faces this much leaf (of 255) grow any. */
const LEAFY = 170
/** The tip bends back towards the crown by this share of the length. */
const CURL = 0.28
/** Its light is that of the crown under it, this much of its own way. */
const OWN_LIGHT = 0.34

const fract = (v: number) => v - Math.floor(v)

/** Grow the leaves of a crown. Fewer than asked for only where there is no crown at all. */
export function growCards(s: CrownSurface, rules: CardRules): CardData {
  const faces = s.index.length / 3
  // the leafy faces by their size, added up
  const upTo = new Float64Array(faces)
  let whole = 0
  for (let f = 0; f < faces; f++) {
    const [a, b, c] = corners(s, f)
    if (s.crown[a * 4]! >= LEAFY && s.crown[b * 4]! >= LEAFY && s.crown[c * 4]! >= LEAFY) whole += area(s.position, a, b, c)
    upTo[f] = whole
  }
  const n = whole > 0 ? rules.count : 0
  const out: CardData = {
    position: new Float32Array(n * CARD_POINTS * 3),
    normal: new Float32Array(n * CARD_POINTS * 3),
    uv: new Float32Array(n * CARD_POINTS * 2),
    crown: new Uint8Array(n * CARD_POINTS * 4),
    root: new Float32Array(n * CARD_POINTS * 3),
    leaf: new Uint8Array(n * CARD_POINTS * 4),
    index: new Uint32Array(n * CARD_CORNERS),
  }
  const at = [0, 0, 0]
  const nrm = [0, 0, 0]
  const way = [0, 0, 0]
  for (let k = 0; k < n; k++) {
    // (steps of the golden ratio: any first part of them is spread evenly over the surface)
    const want = fract(0.5 + k * 0.6180339887498949) * whole
    let lo = 0
    let hi = faces - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (upTo[mid]! < want) lo = mid + 1
      else hi = mid
    }
    const abc = corners(s, lo)
    const r1 = Math.sqrt(chance(k, 1))
    const r2 = chance(k, 2)
    const share = [1 - r1, r1 * (1 - r2), r1 * r2]
    const first = k * CARD_POINTS
    for (let c = 0; c < 3; c++) {
      at[c] = mix3(s.position, abc, share, 3, c)
      nrm[c] = mix3(s.normal, abc, share, 3, c)
    }
    unit(nrm)
    // along the surface: down it, more or less, and off to a side
    const turn = (chance(k, 3) - 0.5) * 2 * Math.PI * (1 - rules.droop * 0.72)
    downhill(nrm, chance(k, 4) * Math.PI * 2, way)
    const across = cross(nrm, way)
    const cs = Math.cos(turn)
    const sn = Math.sin(turn)
    for (let c = 0; c < 3; c++) way[c] = way[c]! * cs + across[c]! * sn
    const side = cross(nrm, way)
    const long = rules.size * (0.72 + 0.56 * chance(k, 5))
    const wide = long * rules.width * 0.5
    const stand = rules.stand * (0.7 + 0.6 * chance(k, 6))
    const roll = (chance(k, 7) - 0.5) * 0.7
    const mark = Math.floor(chance(k, 8) * 256)
    // which way it catches the light
    const lit = [0, 1, 2].map((c) => nrm[c]! + (way[c]! * -stand + side[c]! * roll) * OWN_LIGHT)
    lit[1]! += 0.18
    unit(lit)
    for (let p = 0; p < CARD_POINTS; p++) {
      const u = OUTLINE[p * 2]!
      const v = OUTLINE[p * 2 + 1]!
      const i = first + p
      const up = stand * v - CURL * v * v + (u * roll * wide) / long
      for (let c = 0; c < 3; c++) {
        out.root[i * 3 + c] = at[c]!
        out.position[i * 3 + c] = at[c]! + way[c]! * long * v + side[c]! * wide * u + nrm[c]! * long * up
        out.normal[i * 3 + c] = lit[c]!
      }
      for (let c = 0; c < 2; c++) out.uv[i * 2 + c] = mix3(s.uv, abc, share, 2, c)
      out.crown[i * 4] = 255
      for (let c = 1; c < 4; c++) out.crown[i * 4 + c] = Math.round(mix3(s.crown, abc, share, 4, c))
      out.leaf[i * 4] = Math.round((u * 0.5 + 0.5) * 255)
      out.leaf[i * 4 + 1] = Math.round(v * 255)
      out.leaf[i * 4 + 2] = mark
    }
    for (let c = 0; c < CARD_CORNERS; c++) out.index[k * CARD_CORNERS + c] = first + FACES[c]!
  }
  return out
}

/** A steady number 0…1 of leaf `k` (`salt`: another one for another question). */
function chance(k: number, salt: number): number {
  let h = Math.imul(k + 1, 0x9e3779b1) ^ Math.imul(salt, 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296
}

const corners = (s: CrownSurface, f: number): [number, number, number] => [s.index[f * 3]!, s.index[f * 3 + 1]!, s.index[f * 3 + 2]!]

const mix3 = (from: ArrayLike<number>, abc: readonly number[], share: readonly number[], size: number, c: number) =>
  from[abc[0]! * size + c]! * share[0]! + from[abc[1]! * size + c]! * share[1]! + from[abc[2]! * size + c]! * share[2]!

function area(p: ArrayLike<number>, a: number, b: number, c: number): number {
  const v = [0, 1, 2].map((k) => p[b * 3 + k]! - p[a * 3 + k]!)
  const w = [0, 1, 2].map((k) => p[c * 3 + k]! - p[a * 3 + k]!)
  return Math.hypot(...cross(v, w)) / 2
}

const cross = (a: readonly number[], b: readonly number[]): [number, number, number] => [
  a[1]! * b[2]! - a[2]! * b[1]!,
  a[2]! * b[0]! - a[0]! * b[2]!,
  a[0]! * b[1]! - a[1]! * b[0]!,
]

function unit(v: number[]): void {
  const l = Math.hypot(v[0]!, v[1]!, v[2]!) || 1
  for (let c = 0; c < 3; c++) v[c]! /= l
}

/** Down along the surface; on a level place, where there is no down, the way `any` (radians) says. */
function downhill(n: readonly number[], any: number, out: number[]): void {
  const flat = Math.max(0, Math.abs(n[1]!) - 0.75) * 4
  const w = [Math.cos(any) * flat, -1 + flat * 0.5, Math.sin(any) * flat]
  const d = w[0]! * n[0]! + w[1]! * n[1]! + w[2]! * n[2]!
  for (let c = 0; c < 3; c++) out[c] = w[c]! - n[c]! * d
  unit(out)
}
