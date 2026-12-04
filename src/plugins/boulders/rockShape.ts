/**
 * A sculpted boulder: a sphere subdivided from an icosahedron, swollen and dented by smooth noise,
 * squat, its bottom flat, and chipped by a few planes so it has broad faces and soft ridges — a
 * painted stone, not a blob. Each shape number is its own stone, the same every time.
 *
 * Pure: no three.js; the plugin turns the arrays into a geometry. Tested in Vitest.
 */
import { cellHash } from './place'

export interface RockMesh {
  /** About one block across, resting on y = 0 (bottom flat), centred on x = z = 0. */
  position: Float32Array
  normal: Float32Array
  /** 0…1 per vertex: dark in dents and low down, light on bulges and up top. */
  shade: Float32Array
  index: Uint32Array
}

export interface RockStyle {
  /** Subdivisions of the icosahedron (2 = 320 triangles). */
  detail: number
  /** How lumpy (0…1). */
  lumps: number
  /** Planes that chip broad faces off. */
  chips: number
  /** Height over width. */
  squat: number
}

const T = (1 + Math.sqrt(5)) / 2
const ICO_V = [
  [-1, T, 0],
  [1, T, 0],
  [-1, -T, 0],
  [1, -T, 0],
  [0, -1, T],
  [0, 1, T],
  [0, -1, -T],
  [0, 1, -T],
  [T, 0, -1],
  [T, 0, 1],
  [-T, 0, -1],
  [-T, 0, 1],
]
const ICO_F = [
  [0, 11, 5],
  [0, 5, 1],
  [0, 1, 7],
  [0, 7, 10],
  [0, 10, 11],
  [1, 5, 9],
  [5, 11, 4],
  [11, 10, 2],
  [10, 7, 6],
  [7, 1, 8],
  [3, 9, 4],
  [3, 4, 2],
  [3, 2, 6],
  [3, 6, 8],
  [3, 8, 9],
  [4, 9, 5],
  [2, 4, 11],
  [6, 2, 10],
  [8, 6, 7],
  [9, 8, 1],
]

/** A unit sphere of shared vertices (indexed). */
export function icosphere(detail: number): { position: number[]; index: number[] } {
  const position: number[] = []
  for (const [x, y, z] of ICO_V) {
    const l = Math.hypot(x!, y!, z!)
    position.push(x! / l, y! / l, z! / l)
  }
  let faces = ICO_F.map((f) => [...f])
  for (let d = 0; d < detail; d++) {
    const mid = new Map<string, number>()
    const midpoint = (a: number, b: number) => {
      const key = a < b ? `${a},${b}` : `${b},${a}`
      let m = mid.get(key)
      if (m === undefined) {
        const x = position[a * 3]! + position[b * 3]!
        const y = position[a * 3 + 1]! + position[b * 3 + 1]!
        const z = position[a * 3 + 2]! + position[b * 3 + 2]!
        const l = Math.hypot(x, y, z)
        m = position.length / 3
        position.push(x / l, y / l, z / l)
        mid.set(key, m)
      }
      return m
    }
    const next: number[][] = []
    for (const [a, b, c] of faces) {
      const ab = midpoint(a!, b!)
      const bc = midpoint(b!, c!)
      const ca = midpoint(c!, a!)
      next.push([a!, ab, ca], [b!, bc, ab], [c!, ca, bc], [ab, bc, ca])
    }
    faces = next
  }
  return { position, index: faces.flat() }
}

/** Smooth 3D value noise in 0…1 for one stone. */
function noise3(x: number, y: number, z: number, seed: number): number {
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const z0 = Math.floor(z)
  const s = (t: number) => t * t * (3 - 2 * t)
  const fx = s(x - x0)
  const fy = s(y - y0)
  const fz = s(z - z0)
  const h = (i: number, j: number, k: number) => cellHash(x0 + i + (z0 + k) * 131, y0 + j, 11, seed)
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t
  return lerp(
    lerp(lerp(h(0, 0, 0), h(1, 0, 0), fx), lerp(h(0, 1, 0), h(1, 1, 0), fx), fy),
    lerp(lerp(h(0, 0, 1), h(1, 0, 1), fx), lerp(h(0, 1, 1), h(1, 1, 1), fx), fy),
    fz,
  )
}

export function rockShape(shape: number, style: RockStyle): RockMesh {
  const seed = 1009 + shape * 7919
  const { position: p, index } = icosphere(style.detail)
  const n = p.length / 3
  const bump = new Float32Array(n)
  // planes that chip faces off: random directions (not straight down), cutting a little into the stone
  const chips: number[] = []
  for (let c = 0; c < style.chips; c++) {
    const u = cellHash(c, 1, 3, seed) * 2 - 1
    const a = cellHash(c, 2, 3, seed) * Math.PI * 2
    const y = 0.15 + 0.85 * Math.abs(u) * (u < 0 ? -0.3 : 1)
    const r = Math.sqrt(Math.max(0, 1 - y * y))
    chips.push(Math.cos(a) * r, y, Math.sin(a) * r, 0.58 + cellHash(c, 4, 3, seed) * 0.22)
  }
  // stretch it a little one way across, so stones are not all round
  const stretch = 1 + cellHash(0, 5, 3, seed) * 0.35
  for (let v = 0; v < n; v++) {
    let x = p[v * 3]!
    let y = p[v * 3 + 1]!
    let z = p[v * 3 + 2]!
    const lump = (noise3(x * 1.6 + 5, y * 1.6, z * 1.6, seed) - 0.5) * 0.7 + (noise3(x * 3.7, y * 3.7 + 2, z * 3.7, seed + 1) - 0.5) * 0.3
    const rad = 1 + lump * style.lumps
    bump[v] = lump
    x *= rad
    y *= rad
    z *= rad
    for (let c = 0; c < chips.length; c += 4) {
      const d = x * chips[c]! + y * chips[c + 1]! + z * chips[c + 2]! - chips[c + 3]!
      if (d > 0) {
        x -= chips[c]! * d
        y -= chips[c + 1]! * d
        z -= chips[c + 2]! * d
      }
    }
    x *= stretch
    // squat, with a flat bottom to sit on
    y = Math.max(y * style.squat, -0.55 * style.squat)
    p[v * 3] = x
    p[v * 3 + 1] = y
    p[v * 3 + 2] = z
  }
  // to about one block across, resting on y = 0
  let minY = Infinity
  let span = 0
  for (let v = 0; v < n; v++) {
    minY = Math.min(minY, p[v * 3 + 1]!)
    span = Math.max(span, Math.abs(p[v * 3]!), Math.abs(p[v * 3 + 2]!))
  }
  const k = 0.5 / span
  const position = new Float32Array(n * 3)
  for (let v = 0; v < n; v++) {
    position[v * 3] = p[v * 3]! * k
    position[v * 3 + 1] = (p[v * 3 + 1]! - minY) * k
    position[v * 3 + 2] = p[v * 3 + 2]! * k
  }
  const normal = vertexNormals(position, index)
  let top = 0
  for (let v = 0; v < n; v++) top = Math.max(top, position[v * 3 + 1]!)
  const shade = new Float32Array(n)
  for (let v = 0; v < n; v++) {
    const h = position[v * 3 + 1]! / (top || 1)
    shade[v] = Math.min(1, Math.max(0, 0.55 + bump[v]! * 1.1 + (h - 0.5) * 0.5))
  }
  return { position, normal, shade, index: Uint32Array.from(index) }
}

/** Smooth normals: each vertex the area-weighted mean of its triangles'. */
export function vertexNormals(position: Float32Array, index: ArrayLike<number>): Float32Array {
  const normal = new Float32Array(position.length)
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t]! * 3
    const b = index[t + 1]! * 3
    const c = index[t + 2]! * 3
    const ux = position[b]! - position[a]!
    const uy = position[b + 1]! - position[a + 1]!
    const uz = position[b + 2]! - position[a + 2]!
    const wx = position[c]! - position[a]!
    const wy = position[c + 1]! - position[a + 1]!
    const wz = position[c + 2]! - position[a + 2]!
    const nx = uy * wz - uz * wy
    const ny = uz * wx - ux * wz
    const nz = ux * wy - uy * wx
    for (const o of [a, b, c]) {
      normal[o] = normal[o]! + nx
      normal[o + 1] = normal[o + 1]! + ny
      normal[o + 2] = normal[o + 2]! + nz
    }
  }
  for (let o = 0; o < normal.length; o += 3) {
    const l = Math.hypot(normal[o]!, normal[o + 1]!, normal[o + 2]!) || 1
    normal[o] = normal[o]! / l
    normal[o + 1] = normal[o + 1]! / l
    normal[o + 2] = normal[o + 2]! / l
  }
  return normal
}
