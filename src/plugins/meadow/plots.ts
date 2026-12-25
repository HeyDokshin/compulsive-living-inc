/**
 * The meadow in square plots: each is grown and laid by itself, so where the ground changed only the plots near by are
 * grown anew. What a cell grows depends on the ground a few cells round it, so growing those plots gives the same meadow
 * as growing all of it. Pure; tested in tests/plugins/meadow/plots.test.ts.
 */
import { Top, type Area, type MeadowGround } from './land'
import { cellsOf, growMeadow, KINDS, type Meadow, type MeadowRules } from './scatter'

/** The least side of a plot (blocks): as the squares things are looked for in the picture by (the engine's `scatter`). */
const SIDE = 8
/** A plant on dry land follows from its cell and the next ones… */
const NEXT = 1
/** …one in the water also from the rocks near by, which come and go with the bank some cells away. */
const ROCKS = 5

/** What tells what grows, beside the ground. */
export interface Growth {
  seed: number
  rules: MeadowRules
  /** How far (cells) a change of the ground may tell in the water. */
  reach: number
}

const enum Stale {
  Waiting = 1,
  Urgent,
}

export class Plots {
  readonly side: number
  readonly cols: number
  readonly rows: number
  /** What grows in each plot. */
  readonly meadows: Meadow[]
  /** What stands in each cell of the island (`Took` flags), so it can be taken. */
  readonly cells: Uint8Array<ArrayBuffer>
  /** Plots to be grown anew: now, for the ground changed there, or in their turn; and how many there are of either. */
  private readonly stale: Uint8Array
  private urgent = 0
  private waiting = 0
  /** Is there water in the plot? */
  private readonly wet: Uint8Array
  private readonly area: Area = { x0: 0, z0: 0, x1: 0, z1: 0 }

  /** `region`: squares of this side keep their kinds of flowers together, so no plot parts one. */
  constructor(
    readonly sizeX: number,
    readonly sizeZ: number,
    region: number,
  ) {
    this.side = Math.max(1, Math.ceil(SIDE / region)) * region
    this.cols = Math.ceil(sizeX / this.side)
    this.rows = Math.ceil(sizeZ / this.side)
    const n = this.cols * this.rows
    this.meadows = Array.from({ length: n }, () => ({ items: Array.from({ length: KINDS }, () => new Float32Array(0)), counts: new Int32Array(KINDS) }))
    this.cells = new Uint8Array(sizeX * sizeZ)
    this.stale = new Uint8Array(n)
    this.wet = new Uint8Array(n)
  }

  /** The plot a cell lies in. */
  at(x: number, z: number): number {
    return Math.floor(x / this.side) + Math.floor(z / this.side) * this.cols
  }

  /** Grow all of them anew, in their turn. */
  all(): void {
    for (let p = 0; p < this.stale.length; p++) {
      if (this.stale[p]) continue
      this.stale[p] = Stale.Waiting
      this.waiting++
    }
  }

  /** The ground changed in this cell: whatever it may tell is grown anew, ahead of the rest. */
  changed(x: number, z: number, by: Growth): void {
    const reach = Math.max(by.reach, ROCKS)
    const { side, cols, rows } = this
    for (let r = Math.max(0, Math.floor((z - reach) / side)); r <= Math.min(rows - 1, Math.floor((z + reach) / side)); r++)
      for (let c = Math.max(0, Math.floor((x - reach) / side)); c <= Math.min(cols - 1, Math.floor((x + reach) / side)); c++) {
        const p = c + r * cols
        // how far the cell is from the plot
        const away = Math.max(c * side - x, x - (c + 1) * side + 1, r * side - z, z - (r + 1) * side + 1)
        if (this.stale[p] === Stale.Urgent || (away > NEXT && !this.wet[p])) continue
        if (this.stale[p]) this.waiting--
        this.stale[p] = Stale.Urgent
        this.urgent++
      }
  }

  /** Grow the plots where the ground changed, and up to `most` of those waiting their turn; `grown` hears of each. */
  grow(ground: MeadowGround, by: Growth, grown: (plot: number, meadow: Meadow) => void, most = Infinity): void {
    const { area, side, cols } = this
    for (let p = 0; p < this.stale.length && (this.urgent > 0 || (this.waiting > 0 && most > 0)); p++) {
      if (!this.stale[p]) continue
      if (this.stale[p] === Stale.Urgent) this.urgent--
      else if (most > 0) {
        this.waiting--
        most--
      } else continue
      this.stale[p] = 0
      area.x0 = (p % cols) * side
      area.z0 = Math.floor(p / cols) * side
      area.x1 = Math.min(this.sizeX, area.x0 + side)
      area.z1 = Math.min(this.sizeZ, area.z0 + side)
      this.wet[p] = 0
      for (let z = area.z0; z < area.z1; z++)
        for (let x = area.x0; x < area.x1; x++) {
          this.cells[x + z * this.sizeX] = 0
          if (ground.top[x + z * this.sizeX] === Top.Water) this.wet[p] = 1
        }
      const meadow = growMeadow(ground, by.seed, by.rules, this.meadows[p], area)
      cellsOf(meadow, this.sizeX, this.sizeZ, this.cells)
      grown(p, meadow)
    }
  }
}
