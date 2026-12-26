/**
 * The shutters of a generated building: boxes at the end of its mesh, a pair beside each window
 * (tools/models/house_windows.py). They swing over the glass on the edge by the window, growing as wide as half of it on
 * the way (the walls leave them less room than the windows ask for).
 * Pure: no three.js, tested in tests/engine/models/shutter-swing.test.ts.
 */

/** A shutter as drawn: its points are the 24 from `first` on. */
export interface Shutter {
  first: number
  /** The axis along the wall (0 x, 2 z), and the one out of it. */
  along: 0 | 2
  out: 0 | 2
  /** Which way is out of the wall, and which way it lies from the window. */
  front: 1 | -1
  away: 1 | -1
  /** Its hinge: along the wall, and how far out it is so that it lies over the window's frame. */
  edge: number
  hinge: number
  /** How much wider it is when shut; its middle, and how much taller. */
  wide: number
  middle: number
  tall: number
}

const POINTS = 24
const CORNERS = 36
/** What stands out of the wall round a window at most, and lies behind it (voxels): farther is a porch, or the room. */
const PROUD = 0.9
const BEHIND = 1.5
/** Shut, it clears the frame by this. */
const CLEAR = 0.04
/** …and laps over it by this, at its hinge, above and below: from the side no light is seen past it. */
const LAP = 0.55

/** The boxes at the end of a mesh, in pairs; none if there are none. */
export function findShutters(position: ArrayLike<number>, index: ArrayLike<number>): Shutter[] {
  const boxes: Array<{ first: number; min: number[]; max: number[] }> = []
  for (let end = index.length; end >= CORNERS; end -= CORNERS) {
    let first = Infinity
    let last = -1
    const used = new Set<number>()
    for (let k = end - CORNERS; k < end; k++) {
      used.add(index[k]!)
      first = Math.min(first, index[k]!)
      last = Math.max(last, index[k]!)
    }
    if (used.size !== POINTS || last - first !== POINTS - 1) break
    const min = [Infinity, Infinity, Infinity]
    const max = [-Infinity, -Infinity, -Infinity]
    for (let i = first; i <= last; i++)
      for (let c = 0; c < 3; c++) {
        min[c] = Math.min(min[c]!, position[i * 3 + c]!)
        max[c] = Math.max(max[c]!, position[i * 3 + c]!)
      }
    // (eight corners, three points in each)
    const places = new Set([...used].map((i) => [0, 1, 2].map((c) => Math.round(position[i * 3 + c]! * 50)).join()))
    if (places.size !== 8) break
    boxes.unshift({ first, min, max })
  }
  const wallEnd = boxes[0]?.first ?? 0
  const out: Shutter[] = []
  for (let k = 0; k + 1 < boxes.length; k += 2) {
    const [a, b] = [boxes[k]!, boxes[k + 1]!]
    const through = a.max[0]! - a.min[0]! < a.max[2]! - a.min[2]! ? 0 : 2
    const along = through === 0 ? 2 : 0
    const [low, high] = a.min[along]! < b.min[along]! ? [a, b] : [b, a]
    const from = low.max[along]!
    const to = high.min[along]!
    if (to <= from) continue
    const front = a.min[through]! + a.max[through]! > 0 ? 1 : -1
    // how far out the window's frame stands, by what lies between the two
    const face = (box: typeof a) => (front > 0 ? box.max[through]! : -box.min[through]!)
    const flat = Math.max(face(a), face(b))
    let proud = flat
    for (let i = 0; i < wallEnd; i++) {
      const [x, y, d] = [position[i * 3 + along]!, position[i * 3 + 1]!, position[i * 3 + through]! * front]
      if (x > from && x < to && y > a.min[1]! && y < a.max[1]! && d > flat - BEHIND && d < flat + PROUD) proud = Math.max(proud, d)
    }
    for (const box of [low, high]) {
      const wide = box.max[along]! - box.min[along]!
      out.push({
        first: box.first,
        along,
        out: through,
        front,
        away: box === low ? -1 : 1,
        edge: box === low ? from : to,
        hinge: Math.max(face(box), (proud + face(box)) / 2) + CLEAR,
        wide: ((to - from) / 2 + LAP) / wide,
        middle: (box.min[1]! + box.max[1]!) / 2,
        tall: 1 + (2 * LAP) / (box.max[1]! - box.min[1]!),
      })
    }
  }
  return out
}

/** Swing a shutter's points to `angle` (0: open on the wall, π: over the window), from how they were drawn into `into`. */
export function swingShutter(
  s: Shutter,
  angle: number,
  from: { position: ArrayLike<number>; normal: ArrayLike<number> },
  into: { position: Float32Array; normal: Float32Array },
  at: number,
): void {
  const c = Math.cos(angle)
  const n = Math.sin(angle)
  const shut = Math.min(1, Math.max(0, angle / Math.PI))
  const wide = 1 + (s.wide - 1) * shut
  const tall = 1 + (s.tall - 1) * shut
  for (let k = 0; k < POINTS; k++) {
    const i = (s.first + k) * 3
    const o = (at + k) * 3
    // (from the hinge: away from the window, and out of the wall)
    const u = (from.position[i + s.along]! - s.edge) * s.away * wide - LAP * shut
    const v = from.position[i + s.out]! * s.front - s.hinge
    into.position[o + 1] = s.middle + (from.position[i + 1]! - s.middle) * tall
    into.position[o + s.along] = s.edge + (u * c - v * n) * s.away
    into.position[o + s.out] = (s.hinge + u * n + v * c) * s.front
    const nu = from.normal[i + s.along]! * s.away
    const nv = from.normal[i + s.out]! * s.front
    into.normal[o + 1] = from.normal[i + 1]!
    into.normal[o + s.along] = (nu * c - nv * n) * s.away
    into.normal[o + s.out] = (nu * n + nv * c) * s.front
  }
}

/** Its picture, into `into`: boards on both sides. As drawn they are on its front alone, and shut it shows its back. */
export function bothSides(
  s: Shutter,
  from: { position: ArrayLike<number>; normal: ArrayLike<number>; uv: ArrayLike<number> },
  into: Float32Array,
  at: number,
): void {
  const facing = (k: number) => from.normal[(s.first + k) * 3 + s.out]! * s.front
  const apart = (k: number, m: number, c: number) => Math.abs(from.position[(s.first + k) * 3 + c]! - from.position[(s.first + m) * 3 + c]!)
  for (let k = 0; k < POINTS; k++) {
    let like = k
    if (facing(k) < -0.9) {
      let least = Infinity
      for (let m = 0; m < POINTS; m++) {
        const far = apart(k, m, 1) + apart(k, m, s.along)
        if (facing(m) > 0.9 && far < least) [least, like] = [far, m]
      }
    }
    into[(at + k) * 2] = from.uv[(s.first + like) * 2]!
    into[(at + k) * 2 + 1] = from.uv[(s.first + like) * 2 + 1]!
  }
}

export const SHUTTER_POINTS = POINTS
export const SHUTTER_CORNERS = CORNERS
