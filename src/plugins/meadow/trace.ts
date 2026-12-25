/** A step this much shallower than how deep the grass lies still holds it. */
const HELD = 0.8
/** Swings a second as the grass comes free, and how fast they die down (a second). */
const SWINGS = 1.7
const DAMPING = 2.2

/** How far grass let go `free` seconds ago swings past where it lies (−1…1): up first, then back, and at rest soon after. */
export function quiver(free: number): number {
  return free <= 0 || free > 4 ? 0 : -Math.sin(free * SWINGS * Math.PI * 2) * Math.exp(-free * DAMPING)
}

/**
 * Where walkers have pressed the grass down: a square of cells around the camera's focus. Each cell holds how far
 * the grass lies (0 … 1) and which way, away from the walker that pressed it. Stepping presses a cell no deeper than
 * one step does; the grass stands back up over a few seconds. The cells stay where they are in the world when the
 * square follows the focus. Packed into a small picture the grass's shader reads.
 */
export class TraceField {
  /** RGBA per cell: direction x and z (128 is none), amount, how far it quivers past that along the direction (128 is not at all). */
  readonly data: Uint8Array
  /** World position of the square's least corner. */
  originX = 0
  originZ = 0
  private amount: Float32Array
  private dx: Float32Array
  private dz: Float32Array
  /** Seconds since the foot came off. */
  private free: Float32Array
  private live = 0
  private dirty = false
  private readonly dir: [number, number] = [0, 0]

  constructor(
    readonly cells: number,
    /** Side of one cell, in blocks. */
    readonly cell: number,
  ) {
    const n = cells * cells
    this.amount = new Float32Array(n)
    this.dx = new Float32Array(n)
    this.dz = new Float32Array(n)
    this.free = new Float32Array(n)
    this.data = new Uint8Array(n * 4)
  }

  /** Side of the whole square, in blocks. */
  get size(): number {
    return this.cells * this.cell
  }

  /** Something is still pressed down. */
  get active(): boolean {
    return this.live > 0
  }

  /** Centre the square on (x, z), by whole cells, keeping what lies inside both. */
  follow(x: number, z: number): void {
    const half = this.cells >> 1
    const ox = (Math.floor(x / this.cell) - half) * this.cell
    const oz = (Math.floor(z / this.cell) - half) * this.cell
    const sx = Math.round((ox - this.originX) / this.cell)
    const sz = Math.round((oz - this.originZ) / this.cell)
    this.originX = ox
    this.originZ = oz
    if (!sx && !sz) return
    if (!this.live) return
    this.dirty = true
    const n = this.cells
    if (Math.abs(sx) >= n || Math.abs(sz) >= n) {
      this.amount.fill(0)
      this.live = 0
      return
    }
    // walk so that a cell is read before it is written over
    const x0 = sx > 0 ? 0 : n - 1
    const xs = sx > 0 ? 1 : -1
    const z0 = sz > 0 ? 0 : n - 1
    const zs = sz > 0 ? 1 : -1
    this.live = 0
    for (let j = 0, z = z0; j < n; j++, z += zs) {
      for (let i = 0, xi = x0; i < n; i++, xi += xs) {
        const fx = xi + sx
        const fz = z + sz
        const to = z * n + xi
        if (fx < 0 || fz < 0 || fx >= n || fz >= n) {
          this.amount[to] = 0
          continue
        }
        const from = fz * n + fx
        const a = this.amount[from]!
        this.amount[to] = a
        this.dx[to] = this.dx[from]!
        this.dz[to] = this.dz[from]!
        this.free[to] = this.free[from]!
        if (a > 0) this.live++
      }
    }
  }

  /** A walker at (x, z) presses the grass within `radius`, softly towards the edge. */
  stamp(x: number, z: number, radius: number, strength: number): void {
    const n = this.cells
    const c = this.cell
    const i0 = Math.max(0, Math.floor((x - radius - this.originX) / c))
    const i1 = Math.min(n - 1, Math.floor((x + radius - this.originX) / c))
    const j0 = Math.max(0, Math.floor((z - radius - this.originZ) / c))
    const j1 = Math.min(n - 1, Math.floor((z + radius - this.originZ) / c))
    const inner = radius * 0.25
    for (let j = j0; j <= j1; j++) {
      const cz = this.originZ + (j + 0.5) * c - z
      for (let i = i0; i <= i1; i++) {
        const cx = this.originX + (i + 0.5) * c - x
        const d = Math.hypot(cx, cz)
        if (d >= radius) continue
        const t = Math.min(1, Math.max(0, (d - inner) / (radius - inner)))
        const k = (1 - t * t * (3 - 2 * t)) * strength
        const at = j * n + i
        const was = this.amount[at]!
        // (still under the foot: it is held)
        if (k > 0.05 && k >= was * HELD) this.free[at] = 0
        if (k <= was) continue
        if (was <= 0) this.live++
        this.amount[at] = Math.min(1, k)
        // away from the walker; right under it, keep the way it already lay
        if (d > 1e-4) {
          this.dx[at] = cx / d
          this.dz[at] = cz / d
        }
        this.dirty = true
      }
    }
  }

  /** The grass stands back up: what is pressed fades with a time constant of `recover` seconds. */
  decay(dt: number, recover: number): void {
    if (!this.live) return
    const k = recover > 0 ? Math.exp(-dt / recover) : 0
    const a = this.amount
    let live = 0
    for (let i = 0; i < a.length; i++) {
      const v = a[i]!
      if (v <= 0) continue
      const next = v * k
      if (next < 1 / 255) a[i] = 0
      else {
        a[i] = next
        this.free[i]! += dt
        live++
      }
    }
    this.live = live
    this.dirty = true
  }

  /** Write the cells into `data`; false when nothing changed since the last time. */
  pack(): boolean {
    if (!this.dirty) return false
    this.dirty = false
    const d = this.data
    for (let i = 0; i < this.amount.length; i++) {
      const a = this.amount[i]!
      d[i * 4] = a > 0 ? Math.round(128 + this.dx[i]! * 127) : 128
      d[i * 4 + 1] = a > 0 ? Math.round(128 + this.dz[i]! * 127) : 128
      d[i * 4 + 2] = Math.round(a * 255)
      d[i * 4 + 3] = a > 0 ? Math.round(128 + quiver(this.free[i]!) * a * 127) : 128
    }
    return true
  }

  amountAt(x: number, z: number): number {
    const at = this.index(x, z)
    return at < 0 ? 0 : this.amount[at]!
  }

  /** Which way the grass at (x, z) lies (reused: copy before the next call). */
  dirAt(x: number, z: number): readonly [number, number] {
    const at = this.index(x, z)
    this.dir[0] = at < 0 ? 0 : this.dx[at]!
    this.dir[1] = at < 0 ? 0 : this.dz[at]!
    return this.dir
  }

  private index(x: number, z: number): number {
    const i = Math.floor((x - this.originX) / this.cell)
    const j = Math.floor((z - this.originZ) / this.cell)
    if (i < 0 || j < 0 || i >= this.cells || j >= this.cells) return -1
    return j * this.cells + i
  }
}
