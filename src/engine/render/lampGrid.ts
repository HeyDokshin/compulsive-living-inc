import { LAMP_STRIDE, type LampList } from './lamps'

/**
 * Lamps listed by where they reach (HEY-226, "clustered" lighting). The island used to be lit by the four
 * lamps that matter most where the camera looks, so walking past a fifth switched one of them off. Here the
 * ground round the camera is cut into square cells, and each cell lists the lamps whose light reaches it (up
 * to four); a pixel adds up only the lamps of its cell. More lamps shine at once for the same work per pixel,
 * and none is switched by walking.
 *
 * Pure (no three.js), nothing made per frame. Tested in Vitest; the shader reads `cells`, `data` and `color`
 * as textures (surfaceWeather.ts).
 */

/** Lamps one cell can list (the four channels of a texel). */
export const CELL_LAMPS = 4
/** Lamps that can shine at once this way. */
export const GRID_LAMPS = 32

/** How a lamp's light fades with distance: full at the lamp, none at its reach (the shader's rule). */
export function lampFade(dx: number, dy: number, dz: number, reach: number): number {
  const fade = Math.max(0, 1 - Math.hypot(dx, dy, dz) / reach)
  return fade * fade
}

export class LampGrid {
  /** Side of a cell (blocks). */
  readonly cell: number
  /** Per cell, the numbers of its lamps + 1 (0: no more): what the shader reads, a `size × size` RGBA texture. */
  readonly cells: Uint8Array
  /** Per lamp: x, y, z, reach; and red, green, blue × brightness (and a spare). The two rows of one texture, `texels`. */
  readonly texels = new Float32Array(GRID_LAMPS * 8)
  readonly data = this.texels.subarray(0, GRID_LAMPS * 4)
  readonly color = this.texels.subarray(GRID_LAMPS * 4)
  /** Lamps shining now. */
  count = 0
  /** The corner of the grid (blocks), on a cell's edge: the cells stand still while the camera moves within one. */
  originX = 0
  originZ = 0
  /** Lamps left out of crowded cells in the last build (each cell counts its own). */
  dropped = 0
  private readonly scores: Float32Array
  private readonly pick = new Int32Array(GRID_LAMPS)
  private readonly pickScore = new Float32Array(GRID_LAMPS)

  constructor(
    /** Cells along a side. */
    readonly size: number,
    /** Blocks along a side. */
    readonly span: number,
  ) {
    this.cell = span / size
    this.cells = new Uint8Array(size * size * CELL_LAMPS)
    this.scores = new Float32Array(size * size * CELL_LAMPS)
  }

  /**
   * List the `most` lamps that matter most from the camera's focus (cx, cy, cz), each in the cells it reaches;
   * their colours scaled by `brightness`.
   */
  build(lamps: LampList, cx: number, cy: number, cz: number, most: number, brightness: number): void {
    const { cell, size, cells, scores, data, color } = this
    this.originX = Math.floor((cx - this.span / 2) / cell) * cell
    this.originZ = Math.floor((cz - this.span / 2) / cell) * cell
    cells.fill(0)
    this.dropped = 0
    const n = lamps.choose(cx, cy, cz, Math.min(most, GRID_LAMPS), this.pick, this.pickScore)
    this.count = n
    const d = lamps.data
    for (let id = 0; id < n; id++) {
      const o = this.pick[id]! * LAMP_STRIDE
      const x = d[o]!
      const y = d[o + 1]!
      const z = d[o + 2]!
      const power = d[o + 6]!
      const reach = d[o + 7]!
      data[id * 4] = x
      data[id * 4 + 1] = y
      data[id * 4 + 2] = z
      data[id * 4 + 3] = reach
      color[id * 4] = d[o + 3]! * power * brightness
      color[id * 4 + 1] = d[o + 4]! * power * brightness
      color[id * 4 + 2] = d[o + 5]! * power * brightness
      const i0 = Math.max(0, Math.floor((x - reach - this.originX) / cell))
      const i1 = Math.min(size - 1, Math.floor((x + reach - this.originX) / cell))
      const j0 = Math.max(0, Math.floor((z - reach - this.originZ) / cell))
      const j1 = Math.min(size - 1, Math.floor((z + reach - this.originZ) / cell))
      for (let j = j0; j <= j1; j++) {
        const z0 = this.originZ + j * cell
        // the cell's nearest point to the lamp: beyond its reach the lamp does not light the cell
        const nz = Math.max(z0, Math.min(z, z0 + cell)) - z
        for (let i = i0; i <= i1; i++) {
          const x0 = this.originX + i * cell
          const nx = Math.max(x0, Math.min(x, x0 + cell)) - x
          if (nx * nx + nz * nz > reach * reach) continue
          const mx = x0 + cell / 2 - x
          const mz = z0 + cell / 2 - z
          const score = (power * reach * reach) / (reach * reach + mx * mx + mz * mz)
          const at = (j * size + i) * CELL_LAMPS
          let slot = 0
          while (slot < CELL_LAMPS && cells[at + slot] !== 0) slot++
          if (slot === CELL_LAMPS) {
            // a crowded cell keeps the lamps that light it most
            this.dropped++
            let weakest = 0
            for (let s = 1; s < CELL_LAMPS; s++) if (scores[at + s]! < scores[at + weakest]!) weakest = s
            if (scores[at + weakest]! >= score) continue
            slot = weakest
          }
          cells[at + slot] = id + 1
          scores[at + slot] = score
        }
      }
    }
  }

  /** The `slot`-th lamp listed where (x, z) is, or −1 (as the shader reads it: past the edge, the edge's cell). */
  at(x: number, z: number, slot: number): number {
    const i = Math.max(0, Math.min(this.size - 1, Math.floor((x - this.originX) / this.cell)))
    const j = Math.max(0, Math.min(this.size - 1, Math.floor((z - this.originZ) / this.cell)))
    return this.cells[(j * this.size + i) * CELL_LAMPS + slot]! - 1
  }
}
