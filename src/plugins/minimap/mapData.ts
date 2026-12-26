/**
 * What the maps are drawn from (pure, tested in tests/plugins/minimap/minimap.test.ts): a place read off its world
 * cell by cell, the fog over what hasn't been walked, and where names fit. Both the round map and the
 * full one use the same data, so they can't disagree.
 */
import type { WaterKind } from '@sdk'

export const Cell = { Sea: 0, River: 1, Pond: 2, Land: 3, Path: 4, Deck: 5 } as const

export interface Bounds {
  x: number
  z: number
  w: number
  d: number
}

export interface MapData extends Bounds {
  kind: Uint8Array
  /** Y one stands at, per cell. */
  height: Uint8Array
  /** The block on top, per cell: an index into `blocks`. */
  top: Uint16Array
  blocks: string[]
  /** The box round all the land (the whole place when there is none). */
  land: Bounds
}

/** The world a place is read from (world coordinates). */
export interface MapSource {
  surfaceY(x: number, z: number): number
  getBlock(x: number, y: number, z: number): string
  isLiquid(id: string): boolean
  /** What kind of water it is, when the generator knows. */
  waterKind(x: number, z: number): WaterKind | null
  isPath(id: string): boolean
  isDeck(id: string): boolean
}

const WATER_CELL: Record<WaterKind, number> = { sea: Cell.Sea, river: Cell.River, pond: Cell.Pond }
export const isWater = (kind: number) => kind <= Cell.Pond

export function scan(src: MapSource, at: Bounds): MapData {
  const n = at.w * at.d
  const m: MapData = { x: at.x, z: at.z, w: at.w, d: at.d, kind: new Uint8Array(n), height: new Uint8Array(n), top: new Uint16Array(n), blocks: [], land: at }
  const index = new Map<string, number>()
  const unknown: number[] = []
  let x0 = at.w
  let z0 = at.d
  let x1 = -1
  let z1 = -1
  for (let z = 0, i = 0; z < at.d; z++)
    for (let x = 0; x < at.w; x++, i++) {
      const wx = at.x + x
      const wz = at.z + z
      const y = src.surfaceY(wx, wz)
      m.height[i] = y
      const id = y > 0 ? src.getBlock(wx, y - 1, wz) : ''
      let t = index.get(id)
      if (t === undefined) {
        t = m.blocks.push(id) - 1
        index.set(id, t)
      }
      m.top[i] = t
      // water lies on top of the highest solid block; a column with nothing at all is open sea
      if (!id || src.isLiquid(src.getBlock(wx, y, wz))) {
        const kind = src.waterKind(wx, wz)
        if (kind) m.kind[i] = WATER_CELL[kind]
        else {
          m.kind[i] = Cell.Pond
          unknown.push(i)
        }
        continue
      }
      m.kind[i] = src.isPath(id) ? Cell.Path : src.isDeck(id) ? Cell.Deck : Cell.Land
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (z < z0) z0 = z
      if (z > z1) z1 = z
    }
  if (x1 >= 0) m.land = { x: at.x + x0, z: at.z + z0, w: x1 - x0 + 1, d: z1 - z0 + 1 }
  if (unknown.length) flood(m, unknown)
  return m
}

/** Water of no known kind: what reaches the place's edge is sea, the rest stays a pond. */
function flood(m: MapData, unknown: number[]): void {
  const open = new Set(unknown)
  const queue = unknown.filter((i) => {
    const x = i % m.w
    const z = (i - x) / m.w
    return x === 0 || z === 0 || x === m.w - 1 || z === m.d - 1
  })
  for (const i of queue) open.delete(i)
  while (queue.length) {
    const i = queue.pop()!
    m.kind[i] = Cell.Sea
    const x = i % m.w
    for (const j of [x > 0 ? i - 1 : -1, x < m.w - 1 ? i + 1 : -1, i - m.w, i + m.w]) if (open.delete(j)) queue.push(j)
  }
}

/** Distance from each cell to the nearest cell of `on`, in cells, up to `max` (two sweeps: near enough to shade by). */
export function distanceTo(m: MapData, on: (kind: number) => boolean, max: number): Float32Array {
  const { w, d } = m
  const out = new Float32Array(w * d)
  for (let i = 0; i < out.length; i++) out[i] = on(m.kind[i]!) ? 0 : max
  const pull = (i: number, j: number, step: number) => {
    const v = out[j]! + step
    if (v < out[i]!) out[i] = v
  }
  for (let z = 0, i = 0; z < d; z++)
    for (let x = 0; x < w; x++, i++) {
      if (x) pull(i, i - 1, 1)
      if (z) pull(i, i - w, 1)
      if (z && x) pull(i, i - w - 1, Math.SQRT2)
      if (z && x < w - 1) pull(i, i - w + 1, Math.SQRT2)
    }
  for (let z = d - 1, i = w * d - 1; z >= 0; z--)
    for (let x = w - 1; x >= 0; x--, i--) {
      if (x < w - 1) pull(i, i + 1, 1)
      if (z < d - 1) pull(i, i + w, 1)
      if (z < d - 1 && x < w - 1) pull(i, i + w + 1, Math.SQRT2)
      if (z < d - 1 && x) pull(i, i + w - 1, Math.SQRT2)
    }
  return out
}

export const inBounds = (b: Bounds, x: number, z: number) => x >= b.x && z >= b.z && x < b.x + b.w && z < b.z + b.d

// --- fog ------------------------------------------------------------------------------------------

/** Blocks along a side of one square of fog (part of the save format). */
export const FOG_CELL = 2

export interface SavedFog {
  w: number
  d: number
  /** A bit per square, rows first, as hex. Left out: all open. */
  seen?: string
}

/** Which squares of a place have been seen. */
export class Fog {
  readonly cols: number
  readonly rows: number
  private bits: Uint8Array
  /** Goes up whenever something opens. */
  version = 1
  open: boolean

  constructor(
    readonly w: number,
    readonly d: number,
    open = false,
  ) {
    this.cols = Math.ceil(w / FOG_CELL)
    this.rows = Math.ceil(d / FOG_CELL)
    this.bits = new Uint8Array(Math.ceil((this.cols * this.rows) / 8))
    this.open = open
  }

  seenSquare(c: number, r: number): boolean {
    if (this.open) return true
    if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return false
    const i = r * this.cols + c
    return (this.bits[i >> 3]! & (1 << (i & 7))) !== 0
  }

  /** Seen at a point of the place (from its first cell). */
  seen(x: number, z: number): boolean {
    return this.seenSquare(Math.floor(x / FOG_CELL), Math.floor(z / FOG_CELL))
  }

  /** Open everything within `radius` blocks of a point; true when something was new. */
  reveal(x: number, z: number, radius: number): boolean {
    if (this.open) return false
    let changed = false
    const r2 = radius * radius
    const r1 = Math.min(this.rows - 1, Math.floor((z + radius) / FOG_CELL))
    const c1 = Math.min(this.cols - 1, Math.floor((x + radius) / FOG_CELL))
    for (let r = Math.max(0, Math.floor((z - radius) / FOG_CELL)); r <= r1; r++)
      for (let c = Math.max(0, Math.floor((x - radius) / FOG_CELL)); c <= c1; c++) {
        const dx = (c + 0.5) * FOG_CELL - x
        const dz = (r + 0.5) * FOG_CELL - z
        if (dx * dx + dz * dz > r2) continue
        const i = r * this.cols + c
        const bit = 1 << (i & 7)
        if (this.bits[i >> 3]! & bit) continue
        this.bits[i >> 3]! |= bit
        changed = true
      }
    if (changed) this.version++
    return changed
  }

  save(): SavedFog {
    if (this.open) return { w: this.w, d: this.d }
    let seen = ''
    for (const b of this.bits) seen += b.toString(16).padStart(2, '0')
    return { w: this.w, d: this.d, seen }
  }

  /** Fog from a save. Anything broken, or of another size, opens the place: land is never hidden by mistake. */
  static load(data: unknown, w: number, d: number): Fog {
    const o = data as Partial<SavedFog> | null | undefined
    const fog = new Fog(w, d)
    const s = o && typeof o === 'object' && o.w === w && o.d === d ? o.seen : undefined
    if (typeof s !== 'string' || s.length !== fog.bits.length * 2 || !/^[0-9a-f]*$/.test(s)) fog.open = true
    else for (let i = 0; i < fog.bits.length; i++) fog.bits[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16)
    return fog
  }
}

// --- what the full map shows -----------------------------------------------------------------------

/** The box round what is known of the land (all of it when nothing is hidden): what lies far off behind fog doesn't count. */
export function knownLand(m: MapData, fog: Fog): Bounds {
  if (fog.open) return m.land
  let [x0, z0, x1, z1] = [m.w, m.d, -1, -1]
  for (let z = 0, i = 0; z < m.d; z++)
    for (let x = 0; x < m.w; x++, i++) {
      if (isWater(m.kind[i]!) || !fog.seen(x, z)) continue
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (z < z0) z0 = z
      z1 = z
    }
  return x1 < 0 ? m.land : { x: m.x + x0, z: m.z + z0, w: x1 - x0 + 1, d: z1 - z0 + 1 }
}

/** Blocks from the middle to the nearer edge of a picture W × H that shows all of a box and `margin` round it, no closer than `least`. */
export function fitRadius(box: Bounds, W: number, H: number, margin: number, least: number): number {
  const scale = Math.min(W / (box.w + margin * 2), H / (box.d + margin * 2))
  return Math.max(least, Math.min(W, H) / 2 / scale)
}

/** A point out of the picture brought to its edge (`inset` px in), towards where it lies; null: it is in the picture. */
export function atEdge(x: number, y: number, W: number, H: number, inset: number): { x: number; y: number; turn: number } | null {
  if (x >= inset && y >= inset && x <= W - inset && y <= H - inset) return null
  const dx = x - W / 2
  const dy = y - H / 2
  const k = Math.min((W / 2 - inset) / Math.abs(dx || 1e-9), (H / 2 - inset) / Math.abs(dy || 1e-9))
  return { x: W / 2 + dx * k, y: H / 2 + dy * k, turn: Math.atan2(dy, dx) }
}

// --- names ----------------------------------------------------------------------------------------

export interface LabelSpot {
  /** The icon's middle and half its size (px). */
  x: number
  y: number
  r: number
  /** The name's size (px). */
  w: number
  h: number
}

/**
 * Where each name goes: under its icon, over it, or beside it, on the map and clear of other names
 * and icons. Earlier spots choose first; null — no room (the legend still has it).
 */
export function placeLabels(spots: readonly LabelSpot[], W: number, H: number): Array<{ x: number; y: number } | null> {
  const taken: Array<[number, number, number, number]> = spots.map((s) => [s.x - s.r, s.y - s.r, s.x + s.r, s.y + s.r])
  return spots.map((s, self) => {
    const tries: Array<[number, number]> = [
      [s.x, s.y + s.r + s.h / 2 + 1],
      [s.x, s.y - s.r - s.h / 2 - 1],
      [s.x + s.r + s.w / 2 + 2, s.y],
      [s.x - s.r - s.w / 2 - 2, s.y],
    ]
    for (const [x, y] of tries) {
      const [x0, y0, x1, y1] = [x - s.w / 2, y - s.h / 2, x + s.w / 2, y + s.h / 2]
      if (x0 < 0 || y0 < 0 || x1 > W || y1 > H) continue
      if (taken.some((b, i) => i !== self && x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1])) continue
      taken.push([x0, y0, x1, y1])
      return { x, y }
    }
    return null
  })
}
