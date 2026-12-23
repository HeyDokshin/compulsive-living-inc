/**
 * A room's reflections: one picture of the room in all directions (a cube map), taken from its middle, that
 * shiny things in it reflect. A plain cube map is right only for a thing standing where it was taken; for a
 * kettle by a wall the reflected ray is followed to the wall of the room it really hits, and the picture is
 * looked up towards that point (`boxProjected`; the shader does the same). No three.js here: the geometry and
 * the decision when to take the picture, tested in Vitest.
 */

/** The room's inside, in world blocks. */
export interface ProbeBox {
  x0: number
  y0: number
  z0: number
  x1: number
  y1: number
  z1: number
}

type Vec = readonly [number, number, number]

/** Where the room is pictured from: its middle, `eye` blocks above the floor (halfway up a room lower than twice that). */
export function probePlace(box: ProbeBox, eye: number): [number, number, number] {
  return [(box.x0 + box.x1) / 2, box.y0 + Math.min(eye, (box.y1 - box.y0) / 2), (box.z0 + box.z1) / 2]
}

/** A ray along an axis still has to meet the walls beside it somewhere. */
const MIN_DIR = 1e-4

/**
 * The direction to look the room's picture up in, for a ray reflected along `dir` (unit) off a thing at `pos`:
 * from where the picture was taken (`probe`) to the point of the room's box the ray hits. Unit, into `out`.
 */
export function boxProjected(dir: Vec, pos: Vec, box: ProbeBox, probe: Vec, out: [number, number, number]): void {
  const lo = [box.x0, box.y0, box.z0]
  const hi = [box.x1, box.y1, box.z1]
  let t = Infinity
  for (let a = 0; a < 3; a++) {
    const d = Math.abs(dir[a]!) < MIN_DIR ? (dir[a]! < 0 ? -MIN_DIR : MIN_DIR) : dir[a]!
    t = Math.min(t, ((d > 0 ? hi[a]! : lo[a]!) - pos[a]!) / d)
  }
  // a thing standing in the wall (or outside): the ray starts at the thing
  t = Math.max(0, t)
  const x = pos[0] + dir[0] * t - probe[0]
  const y = pos[1] + dir[1] * t - probe[1]
  const z = pos[2] + dir[2] * t - probe[2]
  const len = Math.hypot(x, y, z)
  if (len < 1e-6) {
    out[0] = dir[0]
    out[1] = dir[1]
    out[2] = dir[2]
    return
  }
  out[0] = x / len
  out[1] = y / len
  out[2] = z / len
}

/** `baked`: pictured when the room is entered; `updated`: and again every few seconds. */
export type ProbeMode = 'baked' | 'updated'

/**
 * When the room is pictured. On entering — once it has settled (its walls and things are in the scene), and
 * once more a little later, for models that loaded late. Then, `updated`, every `every` seconds; `baked`, only
 * when asked (`refresh`: the room changed).
 */
export class ProbeClock {
  mode: ProbeMode = 'baked'
  /** Seconds between pictures of an `updated` room. */
  every = 4
  /** Seconds after entering before the first picture, and from it to the second. */
  settle = 0.3
  late = 2
  /** Pictures taken since the room was entered. */
  captures = 0
  private inside = false
  private wait = Infinity
  private asked = false

  enter(): void {
    this.inside = true
    this.captures = 0
    this.wait = this.settle
  }

  leave(): void {
    this.inside = false
    this.asked = false
    this.wait = Infinity
  }

  /** The room changed: picture it at the next frame. */
  refresh(): void {
    if (this.inside) this.asked = true
  }

  /** A frame of `dt` seconds passed: is the room to be pictured now? */
  due(dt: number): boolean {
    if (!this.inside) return false
    // the mode was switched while in the room: start (or stop) the regular pictures
    if (this.captures >= 2) {
      if (this.mode === 'baked') this.wait = Infinity
      else if (this.wait > this.every) this.wait = this.every
    }
    this.wait -= dt
    if (this.wait > 1e-6 && !this.asked) return false
    this.asked = false
    this.captures++
    this.wait = this.captures === 1 ? this.late : this.mode === 'updated' ? this.every : Infinity
    return true
  }
}
