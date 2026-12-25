/**
 * What the picture shows, exactly (pure, tested): the lens's four sides, the rolled world, and the ground that stands
 * in the way — from close up the camera looks over the crest of the nearest rise, and most of the plants in front of
 * it are behind that. `ViewCull.inView` asks the same with a wide margin and knows of no hills; this is for what is
 * chosen by the thousand (see `Scatters`).
 */

/** How the world rolls away: y falls by `k` · (the way from (x, z) along the unit direction (dx, dz))². */
export interface Roll {
  k: number
  x: number
  z: number
  dx: number
  dz: number
}

/** The camera, as `Sight` needs it. */
export interface SightCamera {
  /** Where it stands. */
  x: number
  y: number
  z: number
  /** The direction it looks along on the ground (unit). */
  fx: number
  fz: number
  /** Tangents of half its lens, across and up. */
  tanW: number
  tanH: number
  /** Projection · view, column by column. */
  matrix: ArrayLike<number>
  /** What is nearer than this along the lens is cut away (blocks): it hides nothing. */
  near: number
}

/** The fan of directions the ground is looked along: this many, over the lens and a little to each side. */
const RAYS = 72
const FAN = 1.25
/** The ground is looked at every block, up to this far. */
const REACH = 72
export class Sight {
  /** Goes up whenever what is seen may differ from before by more than `slack` allows for. */
  version = 0
  /** Everything is held this much bigger (blocks): sway, and the camera's moves between two versions. */
  slack = 0.5

  private readonly planes = new Float64Array(16)
  private readonly roll: Roll = { k: 0, x: 0, z: 0, dx: 0, dz: -1 }
  private ex = 0
  private ey = 0
  private ez = 0
  private fx = 0
  private fz = -1
  /** Half the fan (radians), and rays per radian. */
  private half = 0
  private perRadian = 0
  /** By ray, then by block of the way: the steepest line of sight the ground up to there stops. */
  private readonly rise = new Float32Array(RAYS * REACH)
  private hills = false
  private readonly ball = new Float64Array(4)
  private tanH = 0
  private readonly last = new Float64Array(12).fill(NaN)
  private lastGround = -1

  /**
   * Point it as the camera stands. `low`: the least height of the ground at world (x, z), null where none hides
   * anything (a room); `ground` its version; `sunk`: how far under that the ground may be drawn.
   */
  aim(cam: SightCamera, roll: Roll, low: ((x: number, z: number) => number) | null, ground: number, sunk: number): void {
    if (!this.moved(cam, roll, low ? ground : -1)) return
    this.version++
    const m = cam.matrix
    const p = this.planes
    for (let i = 0; i < 4; i++) {
      const row = i >> 1
      const sign = i & 1 ? -1 : 1
      const a = m[3]! + sign * m[row]!
      const b = m[7]! + sign * m[4 + row]!
      const c = m[11]! + sign * m[8 + row]!
      const n = Math.hypot(a, b, c)
      p[i * 4] = a / n
      p[i * 4 + 1] = b / n
      p[i * 4 + 2] = c / n
      p[i * 4 + 3] = (m[15]! + sign * m[12 + row]!) / n
    }
    Object.assign(this.roll, roll)
    this.ex = cam.x
    this.ey = cam.y
    this.ez = cam.z
    this.fx = cam.fx
    this.fz = cam.fz
    this.tanH = cam.tanH
    this.hills = low !== null
    if (low) this.look(cam, low, sunk)
  }

  /** Has the view moved (blocks, at the far end of what is looked at) by about half the slack since the last version? */
  private moved(cam: SightCamera, roll: Roll, ground: number): boolean {
    const l = this.last
    const far = 30
    const by =
      Math.abs(cam.x - l[0]!) +
      Math.abs(cam.y - l[1]!) * 1.5 +
      Math.abs(cam.z - l[2]!) +
      (Math.abs(cam.fx - l[3]!) + Math.abs(cam.fz - l[4]!) + Math.abs(cam.tanW - l[5]!) + Math.abs(cam.tanH - l[6]!) + Math.abs(cam.matrix[6]! - l[7]!)) * far +
      Math.abs(roll.k - l[8]!) * far * far +
      Math.abs(roll.x - l[9]!) * 0.5 +
      Math.abs(roll.z - l[10]!) * 0.5 +
      Math.abs(cam.near - l[11]!)
    if (by < this.slack * 0.5 && ground === this.lastGround) return false
    l[0] = cam.x
    l[1] = cam.y
    l[2] = cam.z
    l[3] = cam.fx
    l[4] = cam.fz
    l[5] = cam.tanW
    l[6] = cam.tanH
    l[7] = cam.matrix[6]!
    l[8] = roll.k
    l[9] = roll.x
    l[10] = roll.z
    l[11] = cam.near
    this.lastGround = ground
    return true
  }

  /** Look along the ground: how steep a line of sight has to be to pass over all of it up to each block of the way. */
  private look(cam: SightCamera, low: (x: number, z: number) => number, sunk: number): void {
    this.half = Math.atan(cam.tanW) * FAN
    this.perRadian = (RAYS - 1) / (2 * this.half)
    const { k, x: rx, z: rz, dx, dz } = this.roll
    const m = cam.matrix
    for (let i = 0; i < RAYS; i++) {
      const a = i / this.perRadian - this.half
      const c = Math.cos(a)
      const s = Math.sin(a)
      // (turned to the right of where it looks)
      const ux = this.fx * c - this.fz * s
      const uz = this.fz * c + this.fx * s
      let most = -Infinity
      for (let d = 0; d < REACH; d++) {
        const away = d + 0.5
        const x = this.ex + ux * away
        const z = this.ez + uz * away
        const top = low(x, z)
        if (top > 0) {
          const along = (x - rx) * dx + (z - rz) * dz
          const y = top - sunk - k * along * along
          if (m[3]! * x + m[7]! * y + m[11]! * z + m[15]! > cam.near) most = Math.max(most, (y - this.ey) / away)
        }
        this.rise[i * REACH + d] = most
      }
    }
  }

  /** Is any of the ball at (x, y, z) with radius r in the picture? */
  seen(x: number, y: number, z: number, r: number): boolean {
    this.ball[0] = x
    this.ball[1] = y
    this.ball[2] = z
    this.ball[3] = r
    return this.seenAt(this.ball, 0)
  }

  /** The same of the ball written in a list from `at` on: x, y, z, radius (asked by the thousand: numbers passed one by one are boxed). */
  seenAt(balls: Float32Array | Float64Array, at: number): boolean {
    const x = balls[at]!
    const y = balls[at + 1]!
    const z = balls[at + 2]!
    const r = balls[at + 3]!
    const o = this.roll
    const along = (x - o.x) * o.dx + (z - o.z) * o.dz
    const flat = y - o.k * along * along
    // (it leans with the roll: its near side stands higher than its middle by that much)
    const wide = r + this.slack
    const p = this.planes
    for (let i = 0; i < 16; i += 4) if (p[i]! * x + p[i + 1]! * flat + p[i + 2]! * z + p[i + 3]! < -wide) return false
    return !this.hills || !this.behindGround(x, z, flat + r + this.slack + 2 * o.k * Math.abs(along) * r, wide)
  }

  /** Is all that lies round (x, z), `wide` to each side and no higher than `top` (before the roll), behind a rise of the ground? For what is wide and flat. */
  hides(x: number, z: number, wide: number, top: number): boolean {
    if (!this.hills) return false
    const o = this.roll
    const near = Math.max(0, Math.abs((x - o.x) * o.dx + (z - o.z) * o.dz) - wide)
    return this.behindGround(x, z, top - o.k * near * near + this.slack, wide + this.slack)
  }

  /** Is all of what is round (x, z), `wide` to each side and up to the height `top` (as drawn), behind the ground? */
  private behindGround(x: number, z: number, top: number, wide: number): boolean {
    const dx = x - this.ex
    const dz = z - this.ez
    const away = Math.hypot(dx, dz)
    const at = Math.min(REACH, Math.floor(away - wide)) - 1
    if (at < 1) return false
    const ahead = dx * this.fx + dz * this.fz
    if (ahead <= 0) return false
    const turn = Math.atan2(dz * this.fx - dx * this.fz, ahead)
    const spread = wide / away
    const from = Math.floor((turn - spread + this.half) * this.perRadian)
    const to = Math.ceil((turn + spread + this.half) * this.perRadian)
    if (from < 0 || to >= RAYS) return false
    const up = top - this.ey
    const steep = up / (up > 0 ? away - wide : away + wide)
    for (let i = from; i <= to; i++) if (steep >= this.rise[i * REACH + at]!) return false
    return true
  }

  /** How many blocks of height the picture's height takes in where the ball written from `at` on stands: the smaller, the bigger things there look. */
  spanAt(balls: Float32Array | Float64Array, at: number): number {
    const x = balls[at]!
    const y = balls[at + 1]!
    const z = balls[at + 2]!
    const o = this.roll
    const along = (x - o.x) * o.dx + (z - o.z) * o.dz
    return 2 * this.tanH * Math.hypot(x - this.ex, y - o.k * along * along - this.ey, z - this.ez)
  }
}
