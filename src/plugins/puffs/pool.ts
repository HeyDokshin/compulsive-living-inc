/**
 * Puffs of breath, steam and smoke: a fixed pool of soft particles that rise, drift with the wind and fade. A full pool
 * drops new puffs instead of growing, and a puff that has lived is gone — sources never pile up. Pure: no three.js.
 */

type Season = 'spring' | 'summer' | 'autumn' | 'winter'

export class PuffPool {
  readonly x: Float32Array
  readonly y: Float32Array
  readonly z: Float32Array
  readonly vx: Float32Array
  readonly vy: Float32Array
  readonly vz: Float32Array
  /** Seconds lived and to live; size (blocks) when fully grown. */
  readonly age: Float32Array
  readonly life: Float32Array
  readonly size: Float32Array
  /** What each puff is (its look: the caller's own numbers, as breath 0, steam 1, smoke 2). */
  readonly kind: Uint8Array
  /** How fast a puff keeps rising whatever slows it (blocks/s): warm smoke does, breath hardly. */
  readonly buoy: Float32Array
  /** Puffs alive: the first `alive` of each array. */
  alive = 0

  constructor(readonly capacity: number) {
    this.x = new Float32Array(capacity)
    this.y = new Float32Array(capacity)
    this.z = new Float32Array(capacity)
    this.vx = new Float32Array(capacity)
    this.vy = new Float32Array(capacity)
    this.vz = new Float32Array(capacity)
    this.age = new Float32Array(capacity)
    this.life = new Float32Array(capacity)
    this.size = new Float32Array(capacity)
    this.kind = new Uint8Array(capacity)
    this.buoy = new Float32Array(capacity)
  }

  /** A new puff; false (and nothing) when the pool is full. */
  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, kind = 0, buoy = 0): boolean {
    if (this.alive >= this.capacity || life <= 0) return false
    const i = this.alive++
    this.x[i] = x
    this.y[i] = y
    this.z[i] = z
    this.vx[i] = vx
    this.vy[i] = vy
    this.vz[i] = vz
    this.age[i] = 0
    this.life[i] = life
    this.size[i] = size
    this.kind[i] = kind
    this.buoy[i] = buoy
    return true
  }

  /** Age every puff by `dt`: they slow by `drag` (per second), rise by `lift` (blocks/s²) and ride the wind. */
  step(dt: number, windX: number, windZ: number, drag: number, lift: number): void {
    const k = Math.exp(-drag * dt)
    let i = 0
    while (i < this.alive) {
      const age = this.age[i]! + dt
      if (age >= this.life[i]!) {
        this.move(--this.alive, i)
        continue
      }
      this.age[i] = age
      const vx = this.vx[i]! * k
      const vy = this.vy[i]! * k + lift * dt
      const vz = this.vz[i]! * k
      this.vx[i] = vx
      this.vy[i] = vy
      this.vz[i] = vz
      this.x[i] = this.x[i]! + (vx + windX) * dt
      this.y[i] = this.y[i]! + (vy + this.buoy[i]!) * dt
      this.z[i] = this.z[i]! + (vz + windZ) * dt
      i++
    }
  }

  clear(): void {
    this.alive = 0
  }

  private move(from: number, to: number): void {
    if (from === to) return
    this.x[to] = this.x[from]!
    this.y[to] = this.y[from]!
    this.z[to] = this.z[from]!
    this.vx[to] = this.vx[from]!
    this.vy[to] = this.vy[from]!
    this.vz[to] = this.vz[from]!
    this.age[to] = this.age[from]!
    this.life[to] = this.life[from]!
    this.size[to] = this.size[from]!
    this.kind[to] = this.kind[from]!
    this.buoy[to] = this.buoy[from]!
  }
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/**
 * How much breath shows (0…1): with a thermometer, from `from` °C down to `full` °C; on the island's own weather,
 * winter shows some and rime on the ground (`frost`, 0…1) shows more.
 */
export function breathAmount(temp: number | null, season: Season, frost: number, from: number, full: number): number {
  if (temp !== null) return smooth(from, full, temp)
  return Math.min(1, Math.max(season === 'winter' ? 0.7 : 0, frost))
}

/**
 * How many of the `n` puffs of a breath are out `at` seconds after it began, let out evenly over `out` of them. All at
 * once they would lie one on another and be a white ball before the face.
 */
export function breathed(at: number, out: number, n: number): number {
  if (at < 0) return 0
  return Math.min(n, 1 + Math.floor((at / out) * n))
}

/** How much steam rises from the ground (0…1): wet ground (`water`, 0…1) in the sun (0…1), never while it rains. */
export function steamAmount(water: number, sun: number, raining: boolean): number {
  if (raining) return 0
  return Math.min(1, Math.max(0, water) * Math.max(0, sun))
}

/**
 * Scatter for how a puff looks (where in the mouth's cloud, how big, how long): a small generator of its own, so
 * the island's chances (`api.random`) are untouched by what is only the look of a frame. Values in [0, 1).
 */
export function scatter(seed = 0x9e3779b9): () => number {
  let s = seed >>> 0 || 1
  return () => {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return (s >>> 0) / 4294967296
  }
}
