/**
 * Walking on the land (pure): a round body against the land's own outline (`contour.ts`), the
 * things that stand on it, and the drop at its edges — for the player, villagers and scenes alike.
 *
 * A column is open from a level when it is land no more than `step` higher or `drop` lower; the
 * outline of the columns that are not is the wall, exactly where the ground is drawn to end. Things
 * take up their whole cell, a circle in its middle, or a part of it (furniture pushed half a cell). People
 * are circles anywhere.
 */
import { cornerMask, edgeAt, onLand, segmentsOf, type Edge } from './contour'
import { NO_GROUND, ringSearch } from '../siteRules'

export interface WalkGround {
  /** The height one stands at on a column's land; `NO_GROUND` over water and off the world. */
  top(x: number, z: number): number
  /** What stands in the column at height `y`: < 0 nothing, 0 something as big as the cell, > 0 something round of this radius. */
  thing(x: number, z: number, y: number): number
  /** The part of the cell taken by what `thing` says is as big as it; null: all of it. */
  part?(x: number, z: number, y: number): Readonly<Box> | null
}

export interface Box {
  x0: number
  z0: number
  x1: number
  z1: number
}

/** Round bodies in the way that stand anywhere (refilled every tick without garbage). */
export class People {
  readonly x: number[] = []
  readonly z: number[] = []
  readonly r: number[] = []
  count = 0
  clear(): void {
    this.count = 0
  }
  add(x: number, z: number, r: number): void {
    this.x[this.count] = x
    this.z[this.count] = z
    this.r[this.count++] = r
  }
}

export interface WalkRules {
  /** The body's radius (blocks, less than half a one). */
  radius: number
  /** How high one steps up, and how deep down (blocks). */
  step: number
  drop: number
}

export interface Walker {
  x: number
  y: number
  z: number
}

/** A body is moved at most this far (blocks) before it is pushed clear again. */
const SUBSTEP = 0.12
const PUSHES = 6
const EPS = 1e-3
/** Overlaps this shallow are nothing. */
const TOUCH = 0.02
/** Samples along a straight line (blocks apart). */
const SWEEP = 0.15
/** Directions tried round a stuck body. */
const CLEAR_DIRS = 16
/** Columns around a body kept at hand: the corners its circle reaches, and the cells round those. */
const W = 4

export class Walking {
  /** How the last `depth` is undone: a unit vector. */
  private px = 0
  private pz = 0
  private readonly edge: Edge = { d: 0, nx: 0, nz: 0 }
  private readonly wall = new Uint8Array(W * W)
  private wx = 0
  private wz = 0
  /** Who else is about (none: they are walked through). */
  readonly people = new People()

  constructor(
    private readonly ground: WalkGround,
    private readonly rules: WalkRules,
  ) {}

  /** The height one stands at in the cell, or `NO_GROUND`: water, or something standing there. */
  stand(x: number, z: number): number {
    const y = this.ground.top(x, z)
    return y === NO_GROUND || this.ground.thing(x, z, y) >= 0 ? NO_GROUND : y
  }

  /** May one walk from a cell to the next? */
  canStep(ax: number, az: number, bx: number, bz: number): boolean {
    const b = this.stand(bx, bz)
    return b !== NO_GROUND && this.opens(b, this.ground.top(ax, az))
  }

  /** The height walked at there, the steps of the ground where they are drawn. */
  floorAt(x: number, z: number): number {
    const i = Math.floor(x + 0.5)
    const j = Math.floor(z + 0.5)
    const g = this.ground
    const own = g.top(Math.floor(x), Math.floor(z))
    if (own === NO_GROUND) return own
    let high = own
    let low = own
    for (let k = 0; k < 4; k++) {
      const y = g.top(i - (k & 1), j - (k >> 1))
      if (y === NO_GROUND || Math.abs(y - own) > this.rules.step) continue
      if (y > high) high = y
      if (y < low) low = y
    }
    for (let h = high; h > low; h--) {
      this.floor = h
      if (onLand(this.reaches, x, z)) return h
    }
    return low
  }
  private floor = 0
  private readonly reaches = (x: number, z: number) => this.ground.top(x, z) >= this.floor

  /** How deep a body at (x, z) is inside anything (≤ 0: clear). */
  inside(x: number, z: number): number {
    const y = this.ground.top(Math.floor(x), Math.floor(z))
    return y === NO_GROUND ? Infinity : this.depth(x, z, y)
  }

  /** Move by (dx, dz), sliding along whatever is in the way. Heights are the caller's (`floorAt`). */
  move(b: Walker, dx: number, dz: number): void {
    const n = Math.ceil(Math.hypot(dx, dz) / SUBSTEP)
    for (let i = 0; i < n; i++) this.slide(b, dx / n, dz / n)
    // something new in the way, or the level changed underfoot: eased clear
    if (!n) this.slide(b, 0, 0)
  }

  /**
   * The nearest spot a body can stand clear at, about as high as `b`, in rings `apart` up to `range`
   * away: puts `b` there. False — none that close.
   */
  clear(b: Walker, range: number, apart: number): boolean {
    for (let d = apart; d <= range + EPS; d += apart)
      for (let i = 0; i < CLEAR_DIRS; i++) {
        const a = (i / CLEAR_DIRS) * Math.PI * 2
        const x = b.x + Math.cos(a) * d
        const z = b.z + Math.sin(a) * d
        const y = this.ground.top(Math.floor(x), Math.floor(z))
        if (!this.opens(y, Math.round(b.y)) || this.depth(x, z, y) > 0) continue
        b.x = x
        b.y = y
        b.z = z
        return true
      }
    return false
  }

  /**
   * The middle of the nearest cell one can stand in and walk away from, up to `range` cells off (only
   * where `ok`): the last resort for a body stuck deep inside something.
   */
  rescue(b: Walker, range: number, ok: (x: number, z: number, y: number) => boolean): boolean {
    const free = (x: number, z: number) => {
      const y = this.stand(x, z)
      return y !== NO_GROUND && ok(x, z, y)
    }
    const c = ringSearch(
      Math.floor(b.x),
      Math.floor(b.z),
      0,
      range,
      (x, z) =>
        free(x, z) &&
        ((free(x + 1, z) && this.canStep(x, z, x + 1, z)) ||
          (free(x - 1, z) && this.canStep(x, z, x - 1, z)) ||
          (free(x, z + 1) && this.canStep(x, z, x, z + 1)) ||
          (free(x, z - 1) && this.canStep(x, z, x, z - 1))),
    )
    if (!c) return false
    b.x = c.x + 0.5
    b.y = this.ground.top(c.x, c.z)
    b.z = c.z + 0.5
    return true
  }

  /** Can a body go straight from (ax, az) to (bx, bz)? */
  straight(ax: number, az: number, bx: number, bz: number): boolean {
    const dx = bx - ax
    const dz = bz - az
    const n = Math.ceil(Math.hypot(dx, dz) / SWEEP)
    let level = this.ground.top(Math.floor(ax), Math.floor(az))
    for (let i = 1; i <= n; i++) {
      const x = ax + (dx * i) / n
      const z = az + (dz * i) / n
      const y = this.ground.top(Math.floor(x), Math.floor(z))
      if (!this.opens(y, level)) return false
      level = y
      if (this.depth(x, z, y) > TOUCH) return false
    }
    return true
  }

  private opens(y: number, from: number): boolean {
    return y !== NO_GROUND && (from === NO_GROUND || (y - from <= this.rules.step && from - y <= this.rules.drop))
  }

  private slide(b: Walker, dx: number, dz: number): void {
    const g = this.ground
    const here = g.top(Math.floor(b.x), Math.floor(b.z))
    const level = here === NO_GROUND ? Math.round(b.y) : here
    let x = b.x + dx
    let z = b.z + dz
    const there = g.top(Math.floor(x), Math.floor(z))
    const from = this.opens(there, level) ? there : level
    let rest = 0
    for (let k = 0; k < PUSHES; k++) {
      rest = this.depth(x, z, from)
      if (rest <= 0) break
      x += this.px * (rest + EPS)
      z += this.pz * (rest + EPS)
      if (k === PUSHES - 1) rest = this.depth(x, z, from)
    }
    const end = g.top(Math.floor(x), Math.floor(z))
    if (!this.opens(end, level)) return
    // pushed onto another step of the ground: what is a wall from there is another matter
    if (end !== from) rest = this.depth(x, z, end)
    if (rest > TOUCH && rest >= this.depth(b.x, b.z, level)) return
    b.x = x
    b.z = z
  }

  /** How deep the body at (x, z), walking at `level`, is inside something; `px`, `pz` lead out. */
  private depth(x: number, z: number, level: number): number {
    const r = this.rules.radius
    const g = this.ground
    let worst = 0
    for (let i = 0; i < this.people.count; i++) {
      const ox = x - this.people.x[i]!
      const oz = z - this.people.z[i]!
      const d = Math.hypot(ox, oz)
      const deep = this.people.r[i]! + r - d
      if (deep <= worst) continue
      worst = deep
      this.px = d > EPS ? ox / d : 1
      this.pz = d > EPS ? oz / d : 0
    }
    // --- the land's outline
    const i0 = Math.floor(x - r + 0.5)
    const i1 = Math.floor(x + r + 0.5)
    const j0 = Math.floor(z - r + 0.5)
    const j1 = Math.floor(z + r + 0.5)
    this.wx = i0 - 1
    this.wz = j0 - 1
    let walls = 0
    for (let cz = j0 - 1; cz <= j1; cz++)
      for (let cx = i0 - 1; cx <= i1; cx++) {
        const y = g.top(cx, cz)
        const shut = !this.opens(y, level)
        this.wall[cx - this.wx + (cz - this.wz) * W] = shut ? 1 : 0
        if (shut) {
          walls++
          continue
        }
        // --- the things standing round about
        const t = g.thing(cx, cz, y)
        if (t < 0) continue
        if (t > 0) {
          const ox = x - cx - 0.5
          const oz = z - cz - 0.5
          const d = Math.hypot(ox, oz)
          const deep = t + r - d
          if (deep <= worst) continue
          worst = deep
          this.px = d > EPS ? ox / d : 1
          this.pz = d > EPS ? oz / d : 0
          continue
        }
        const part = g.part?.(cx, cz, y)
        const x0 = part ? part.x0 : cx
        const x1 = part ? part.x1 : cx + 1
        const z0 = part ? part.z0 : cz
        const z1 = part ? part.z1 : cz + 1
        const qx = Math.min(Math.max(x, x0), x1)
        const qz = Math.min(Math.max(z, z0), z1)
        const ox = x - qx
        const oz = z - qz
        const d = Math.hypot(ox, oz)
        if (d > 0) {
          if (r - d <= worst) continue
          worst = r - d
          this.px = ox / d
          this.pz = oz / d
          continue
        }
        // the middle is in it: out by the nearest side
        const sx = Math.min(x - x0, x1 - x)
        const sz = Math.min(z - z0, z1 - z)
        const deep = Math.min(sx, sz) + r
        if (deep <= worst) continue
        worst = deep
        this.px = sx < sz ? (x - x0 < x1 - x ? -1 : 1) : 0
        this.pz = sx < sz ? 0 : z - z0 < z1 - z ? -1 : 1
      }
    if (!walls) return worst
    let near = Infinity
    let nx = 0
    let nz = 0
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const m = cornerMask(this.open, i, j)
        if (m === 0 || m === 15) continue
        const s = segmentsOf(m)
        for (let k = 0; k < s.length; k += 4) {
          const ax = i + s[k]!
          const az = j + s[k + 1]!
          const ex = i + s[k + 2]! - ax
          const ez = j + s[k + 3]! - az
          const f = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)))
          const ox = x - ax - ex * f
          const oz = z - az - ez * f
          const d = Math.hypot(ox, oz)
          if (d < near) ((near = d), (nx = ox), (nz = oz))
        }
      }
    const ci = Math.floor(x + 0.5)
    const cj = Math.floor(z + 0.5)
    // (of the open ground, so that where two pieces of it meet at a corner there is no way across)
    const e = edgeAt(cornerMask(this.open, ci, cj), x - ci, z - cj, this.edge)
    const within = e.d < 0
    const deep = within ? r + Math.min(near, 1) : r - near
    if (deep <= worst) return worst
    if (near > EPS && near < 1) {
      const k = (within ? -1 : 1) / near
      this.px = nx * k
      this.pz = nz * k
    } else {
      this.px = -e.nx
      this.pz = -e.nz
    }
    return deep
  }
  private readonly open = (x: number, z: number) => this.wall[x - this.wx + (z - this.wz) * W] === 0
}
