import type { Entities } from '../ecs/Entities'
import type { Entity } from '../types'
import type { Box } from './land/walk'

/** A number per cell (asked many times per tick: no strings). */
const cellKey = (x: number, z: number) => (x + 32768) * 65536 + (z + 32768)

/**
 * Index of entities that block walking (`blocker` component: footprint w × d cells around the
 * entity, h cells tall; a `round` one only a circle in the middle of its cell). Trees, rocks,
 * buildings… A `loose` one lies where it lies, not cell by cell: every cell it reaches into counts, and how much
 * of each it takes is known. The engine answers `movement:blocked` and `movement:round` from it.
 */
export class Blockers {
  /** What stands in each cell, the latest first. */
  private cells = new Map<number, Array<{ y: number; h: number; round: number; part: Box | null; entity: Entity }>>()
  private owned = new WeakMap<Entity, number[]>()

  constructor(entities: Entities) {
    const q = entities.world.with('blocker', 'transform')
    q.onEntityAdded.subscribe((e) => this.add(e))
    q.onEntityRemoved.subscribe((e) => this.remove(e))
    for (const e of q) this.add(e)
  }

  /** The cells an entity covers. */
  static footprint(e: Entity): Array<[number, number]> {
    const t = e.transform!
    const w = e.blocker?.w ?? 1
    const d = e.blocker?.d ?? 1
    if (e.blocker?.loose) {
      const out: Array<[number, number]> = []
      for (let z = Math.floor(t.z - d / 2 + 0.001); z < t.z + d / 2 - 0.001; z++)
        for (let x = Math.floor(t.x - w / 2 + 0.001); x < t.x + w / 2 - 0.001; x++) out.push([x, z])
      return out
    }
    const x0 = Math.floor(t.x - w / 2 + 0.001)
    const z0 = Math.floor(t.z - d / 2 + 0.001)
    const out: Array<[number, number]> = []
    for (let dz = 0; dz < d; dz++) for (let dx = 0; dx < w; dx++) out.push([x0 + dx, z0 + dz])
    return out
  }

  at(x: number, z: number): Entity | undefined {
    return this.cells.get(cellKey(x, z))?.[0]!.entity
  }

  /** Is (x, y, z) inside a blocker (from just under its base to its height)? */
  isBlocked(x: number, y: number, z: number): boolean {
    const all = this.cells.get(cellKey(x, z))
    if (!all) return false
    for (const c of all) if (y >= c.y - 1 && y <= c.y + c.h) return true
    return false
  }

  /** The radius of what stands in the cell, if it is all round (0 otherwise). */
  roundAt(x: number, y: number, z: number): number {
    const all = this.cells.get(cellKey(x, z))
    let r = 0
    if (all)
      for (const c of all) {
        if (y < c.y - 1 || y > c.y + c.h) continue
        if (!c.round) return 0
        r = Math.max(r, c.round)
      }
    return r
  }

  private readonly box: Box = { x0: 0, z0: 0, x1: 0, z1: 0 }
  /** How much of the cell is taken, if not all of it (good until the next call). */
  partAt(x: number, y: number, z: number): Readonly<Box> | null {
    const all = this.cells.get(cellKey(x, z))
    if (!all) return null
    const b = this.box
    b.x0 = b.z0 = Infinity
    b.x1 = b.z1 = -Infinity
    for (const c of all) {
      if (y < c.y - 1 || y > c.y + c.h) continue
      if (!c.part) return null
      b.x0 = Math.min(b.x0, c.part.x0)
      b.z0 = Math.min(b.z0, c.part.z0)
      b.x1 = Math.max(b.x1, c.part.x1)
      b.z1 = Math.max(b.z1, c.part.z1)
    }
    return b.x1 > b.x0 ? b : null
  }

  /** Re-index one entity after it moved or changed size. */
  update(e: Entity): void {
    this.remove(e)
    if (e.blocker && e.transform) this.add(e)
  }

  private add(e: Entity): void {
    const y = Math.round(e.transform!.y)
    const h = e.blocker?.h ?? 3
    const round = e.blocker?.round ?? 0
    const keys: number[] = []
    for (const [x, z] of Blockers.footprint(e)) {
      const k = cellKey(x, z)
      keys.push(k)
      const c = { y, h, round, part: partOf(e, x, z), entity: e }
      const all = this.cells.get(k)
      if (all) all.unshift(c)
      else this.cells.set(k, [c])
    }
    this.owned.set(e, keys)
  }

  private remove(e: Entity): void {
    for (const k of this.owned.get(e) ?? []) {
      const all = this.cells.get(k)
      const i = all?.findIndex((c) => c.entity === e) ?? -1
      if (i < 0) continue
      all!.splice(i, 1)
      if (!all!.length) this.cells.delete(k)
    }
    this.owned.delete(e)
  }
}

/** What a loose blocker takes of the cell; null: all of it. */
function partOf(e: Entity, x: number, z: number): Box | null {
  const { w = 1, d = 1, loose, round } = e.blocker ?? {}
  if (!loose || round) return null
  const t = e.transform!
  const b = { x0: Math.max(x, t.x - w / 2), z0: Math.max(z, t.z - d / 2), x1: Math.min(x + 1, t.x + w / 2), z1: Math.min(z + 1, t.z + d / 2) }
  return b.x1 - b.x0 > 0.999 && b.z1 - b.z0 > 0.999 ? null : b
}
