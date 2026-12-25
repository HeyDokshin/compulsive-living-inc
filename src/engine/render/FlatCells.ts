/**
 * Cells of the island whose surface plugins draw themselves (`render.ground.flatten`), a set each: a pier's deck over
 * the sea, boards laid on the ground. One stands on the block's top there, or so far over it as the boards are high.
 * Pure: no three.js.
 */

/** Beside boards the way up onto them begins this far off (blocks). */
const STEP = 0.16

interface Flat {
  cells: ReadonlySet<number>
  over: number
}

export class FlatCells {
  private readonly sets = new Map<string, Flat>()
  /** How far over its block's top one stands in each cell. */
  private readonly over = new Map<number, number>()
  private high = false

  /** `width`: cells across the island (a cell is x + z · width). */
  constructor(private readonly width: () => number) {}

  /** This one's cells from now on; those that came or went, or have another height, go into `changed`. */
  set(id: string, cells: ReadonlySet<number> | null, over: number, changed: number[]): void {
    const was = this.sets.get(id)
    if (!was && !cells?.size) return
    if (cells?.size) this.sets.set(id, { cells: new Set(cells), over })
    else this.sets.delete(id)
    const before = new Map(this.over)
    this.over.clear()
    this.high = false
    for (const s of this.sets.values()) {
      if (s.over > 0) this.high = true
      for (const c of s.cells) this.over.set(c, Math.max(this.over.get(c) ?? 0, s.over))
    }
    for (const [c, o] of this.over) if (before.get(c) !== o) changed.push(c)
    for (const c of before.keys()) if (!this.over.has(c)) changed.push(c)
  }

  /** The cells themselves. */
  cells(): IterableIterator<number> {
    return this.over.keys()
  }
  has(x: number, z: number): boolean {
    return this.over.size > 0 && this.over.has(Math.floor(x) + Math.floor(z) * this.width())
  }

  /** How far over the blocks' tops one stands at (x, z): on the boards, or beside them on the way up; `level(a, b)`: do the columns of two cells end at one height (null: nobody walks up here, a plant stands on the ground)? */
  rise(x: number, z: number, level: ((ax: number, az: number, bx: number, bz: number) => boolean) | null): number {
    if (!this.high) return 0
    const w = this.width()
    const cx = Math.floor(x)
    const cz = Math.floor(z)
    const here = this.over.get(cx + cz * w)
    if (here !== undefined) return here
    if (!level) return 0
    let up = 0
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const over = this.over.get(cx + dx + (cz + dz) * w)
        if (!over) continue
        const d = Math.hypot(Math.max(cx + dx - x, 0, x - cx - dx - 1), Math.max(cz + dz - z, 0, z - cz - dz - 1))
        if (d < STEP && over * (1 - d / STEP) > up && level(cx, cz, cx + dx, cz + dz)) up = over * (1 - d / STEP)
      }
    return up
  }

  /** The ground under boards in as few pieces as rows make: runs of cells, those of one width under each other together. */
  boards(topAt: (x: number, z: number) => number, each: (x0: number, z0: number, x1: number, z1: number, top: number) => void): void {
    if (!this.high) return
    const w = this.width()
    const left = new Set<number>()
    for (const [c, o] of this.over) if (o > 0) left.add(c)
    for (const c of [...left].sort((a, b) => a - b)) {
      if (!left.has(c)) continue
      const x0 = c % w
      const z0 = (c - x0) / w
      const top = topAt(x0, z0)
      const fits = (x: number, z: number) => x < w && left.has(x + z * w) && topAt(x, z) === top
      let x1 = x0 + 1
      while (fits(x1, z0)) x1++
      let z1 = z0 + 1
      for (let whole = true; whole;) {
        for (let x = x0; x < x1 && whole; x++) whole = fits(x, z1)
        if (whole) z1++
      }
      for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) left.delete(x + z * w)
      each(x0, z0, x1, z1, top)
    }
  }
}
