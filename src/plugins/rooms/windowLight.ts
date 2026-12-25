/**
 * Where the light of a window falls in a room: the window's rectangle carried along the light onto
 * the floor, and where the floor ends at a wall, on up that wall. The patch follows the sun through
 * the day (and the moon at night) and breaks at the foot of a wall instead of lying over it.
 *
 * Which part of the window lights which surface is a matter of straight lines: how long the light
 * travels to the floor grows evenly with the height it started at, and how long to a side wall
 * shrinks evenly along the window — so each surface takes a convex piece of the window, cut out of
 * its rectangle by at most two lines.
 *
 * Pure (no three.js), no allocation per call: tested in Vitest.
 */

/** A window in a wall: `plane` is the wall's inner face (x for a wall along z, z for one along x), `a`…`b` along it, `y0`…`y1` up. */
export interface WindowRect {
  alongX: boolean
  plane: number
  a: number
  b: number
  y0: number
  y1: number
  /** Into the room (x, z): one of them ±1. */
  inward: readonly [number, number]
}

/** The room inside its walls, and its floor's height. */
export interface Inside {
  x0: number
  x1: number
  z0: number
  z1: number
  floor: number
}

/** Numbers per corner: x, y, z, then u, v in the window (0…1 across and up; beyond with a margin), then how far the light came. */
export const VERT = 6
const CORNERS = 8

export interface PatchPart {
  surface: 'floor' | 'wall'
  /** For a wall: its normal into the room (x, z). */
  nx: number
  nz: number
  count: number
  verts: Float32Array
}

/** Room for the parts of one window: the floor, the wall across and a side wall. */
export const makeParts = (): PatchPart[] => [0, 1, 2].map(() => ({ surface: 'floor', nx: 0, nz: 0, count: 0, verts: new Float32Array(CORNERS * VERT) }))

// a polygon in the window's own plane (s along the wall, y up), and one being cut from it
const polyA = new Float64Array(CORNERS * 2)
const polyB = new Float64Array(CORNERS * 2)

/** Keep of `src` (n corners) what has cs·s + cy·y + c0 ≥ 0, into `dst`; how many corners are left. */
function cut(src: Float64Array, n: number, dst: Float64Array, cs: number, cy: number, c0: number): number {
  let m = 0
  for (let i = 0; i < n; i++) {
    const s0 = src[i * 2]!
    const y0 = src[i * 2 + 1]!
    const j = (i + 1) % n
    const s1 = src[j * 2]!
    const y1 = src[j * 2 + 1]!
    const f0 = cs * s0 + cy * y0 + c0
    const f1 = cs * s1 + cy * y1 + c0
    if (f0 >= 0 && m < CORNERS) {
      dst[m * 2] = s0
      dst[m * 2 + 1] = y0
      m++
    }
    if (f0 >= 0 !== f1 >= 0 && m < CORNERS) {
      const k = f0 / (f0 - f1)
      dst[m * 2] = s0 + (s1 - s0) * k
      dst[m * 2 + 1] = y0 + (y1 - y0) * k
      m++
    }
  }
  return m
}

/**
 * The patches of a window's light for a direction towards the light (unit): fills `out` and returns
 * how many of its parts are used (0: the light does not come in through this window). `margin`
 * (blocks) widens the window's rectangle on every side, for an edge that fades out.
 */
export function windowPatch(win: WindowRect, dir: readonly [number, number, number], room: Inside, margin: number, out: PatchPart[]): number {
  // the light travels against `dir`
  const tx = -dir[0]
  const ty = -dir[1]
  const tz = -dir[2]
  const deep = win.alongX ? tz * win.inward[1] : tx * win.inward[0]
  if (ty > -1e-3 || deep < 1e-3) return 0
  // how long to the floor: (y − floor) / −ty
  const fy = -1 / ty
  const f0 = room.floor / ty
  // …to the wall across: the same for the whole window
  const far = win.alongX ? (win.inward[1] > 0 ? room.z1 : room.z0) : win.inward[0] > 0 ? room.x1 : room.x0
  const across = Math.abs(far - win.plane) / deep
  // …to a side wall: (side − s) / ts, if the light leans that way at all
  const ts = win.alongX ? tx : tz
  const leans = Math.abs(ts) > 1e-6
  const side = win.alongX ? (ts > 0 ? room.x1 : room.x0) : ts > 0 ? room.z1 : room.z0
  const ss = leans ? -1 / ts : 0
  const s0 = leans ? side / ts : Infinity

  const sa = win.a - margin
  const sb = win.b + margin
  const ya = Math.max(room.floor, win.y0 - margin)
  const yb = win.y1 + margin
  let used = 0
  for (let surface = 0; surface < 3; surface++) {
    if (surface === 2 && !leans) break
    polyA[0] = polyA[6] = sa
    polyA[2] = polyA[4] = sb
    polyA[1] = polyA[3] = ya
    polyA[5] = polyA[7] = yb
    let n = 4
    // this surface is reached no later than the other two
    if (surface === 0) {
      n = cut(polyA, n, polyB, 0, -fy, across - f0)
      if (leans) n = cut(polyB, n, polyA, ss, -fy, s0 - f0)
      else polyA.set(polyB.subarray(0, n * 2))
    } else if (surface === 1) {
      n = cut(polyA, n, polyB, 0, fy, f0 - across)
      if (leans) n = cut(polyB, n, polyA, ss, 0, s0 - across)
      else polyA.set(polyB.subarray(0, n * 2))
    } else {
      n = cut(polyA, n, polyB, -ss, fy, f0 - s0)
      n = cut(polyB, n, polyA, -ss, 0, across - s0)
    }
    if (n < 3) continue
    const part = out[used++]!
    part.surface = surface === 0 ? 'floor' : 'wall'
    // the wall across looks back at the window, a side wall against the light's lean
    const back = surface === 1 ? -1 : 0
    const lean = surface === 2 ? -Math.sign(ts) : 0
    part.nx = win.alongX ? lean : back * win.inward[0]
    part.nz = win.alongX ? back * win.inward[1] : lean
    part.count = n
    for (let i = 0; i < n; i++) {
      const s = polyA[i * 2]!
      const y = polyA[i * 2 + 1]!
      const t = surface === 0 ? fy * y + f0 : surface === 1 ? across : ss * s + s0
      const o = i * VERT
      part.verts[o] = (win.alongX ? s : win.plane) + tx * t
      part.verts[o + 1] = y + ty * t
      part.verts[o + 2] = (win.alongX ? win.plane : s) + tz * t
      part.verts[o + 3] = (s - win.a) / (win.b - win.a)
      part.verts[o + 4] = (y - win.y0) / (win.y1 - win.y0)
      part.verts[o + 5] = t
    }
  }
  return used
}

/**
 * Towards the light at an hour of light (`sunHour`: sunrise at 6, sunset at 18), into `out` (unit):
 * the sun climbs to `noonDeg` over the horizon at noon, standing at `azimuthDeg` then (0: towards
 * +z, 90: +x), and crosses half the sky from one side to the other; at night the moon goes back
 * along the same road, as the light out of doors does. Returns how high it stands, 0 at the horizon …
 * 1 at its highest.
 */
export function lightDirection(sunHour: number, noonDeg: number, azimuthDeg: number, out: [number, number, number]): number {
  const h = ((sunHour % 24) + 24) % 24
  const day = h >= 6 && h <= 18
  const p = day ? (h - 6) / 12 : ((h < 6 ? h + 24 : h) - 18) / 12
  const k = Math.sin(Math.PI * p)
  const el = ((noonDeg * Math.PI) / 180) * k
  const az = ((azimuthDeg + (day ? p - 0.5 : 0.5 - p) * 180) * Math.PI) / 180
  out[0] = Math.cos(el) * Math.sin(az)
  out[1] = Math.sin(el)
  out[2] = Math.cos(el) * Math.cos(az)
  return k
}
