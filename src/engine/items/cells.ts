import { sameFinish, type Finish } from './finish'
/**
 * Cells that hold stacks of things — pockets, a chest (pure, tested in tests/engine/items/cells.test.ts):
 * what happens when a stack is dragged from one cell onto another, in the same row of cells or another.
 */

export type Cell = { finish?: Finish; id: string; count: number } | null

/**
 * The stack in `from[a]` is put on `to[b]`: into an empty cell it moves, onto the same thing it tops the
 * stack up (what doesn't fit stays where it was), onto anything else the two change places.
 * False: nothing changed (no stack there, the same cell, a full stack of the same thing).
 */
export function moveCell(from: Cell[], a: number, to: Cell[], b: number, maxStack: (id: string) => number): boolean {
  const sa = from[a]
  if (!sa || a >= from.length || b < 0 || b >= to.length || (from === to && a === b)) return false
  const sb = to[b] ?? null
  if (sb && sb.id === sa.id && sameFinish(sa.finish, sb.finish)) {
    const n = Math.min(maxStack(sb.id) - sb.count, sa.count)
    if (n <= 0) return false
    sb.count += n
    sa.count -= n
    if (sa.count <= 0) from[a] = null
    return true
  }
  from[a] = sb
  to[b] = sa
  return true
}
