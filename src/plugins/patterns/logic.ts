/**
 * The home computer's rules, pure (tested in tests/plugins/patterns/patterns.test.ts): a pattern is
 * a square of cells drawn by hand; so many of them are kept under names.
 */
import { encodePattern, isOwnPattern, PATTERN_GRID, type OwnPattern } from '@sdk'

export interface Saved {
  id: OwnPattern
  name: string
}

export const NAME_LENGTH = 24

export const blank = (): boolean[] => Array.from({ length: PATTERN_GRID * PATTERN_GRID }, () => false)

/** The drawing with one cell painted or rubbed out (the same drawing when nothing changes). */
export function paint(cells: readonly boolean[], i: number, on: boolean): readonly boolean[] {
  if (i < 0 || i >= cells.length || cells[i] === on) return cells
  const next = [...cells]
  next[i] = on
  return next
}

/** Keep a drawing under a name: a new one if there is room, or the new name for one kept already. */
export function keep(
  list: readonly Saved[],
  cells: readonly boolean[],
  name: string,
  max: number,
): { list: readonly Saved[]; result: 'saved' | 'renamed' | 'empty' | 'unnamed' | 'full' } {
  const title = name.trim().slice(0, NAME_LENGTH)
  if (!cells.some(Boolean)) return { list, result: 'empty' }
  if (!title) return { list, result: 'unnamed' }
  const id = encodePattern(cells)
  if (list.some((p) => p.id === id)) return { list: list.map((p) => (p.id === id ? { id, name: title } : p)), result: 'renamed' }
  if (list.length >= max) return { list, result: 'full' }
  return { list: [...list, { id, name: title }], result: 'saved' }
}

export function drop(list: readonly Saved[], id: string): Saved[] {
  return list.filter((p) => p.id !== id)
}

/** The patterns as saved; what is broken, kept twice or over the limit is left out. */
export function loadSaved(d: unknown, max: number): Saved[] {
  const raw = (d as { saved?: unknown } | undefined)?.saved
  const out: Saved[] = []
  for (const p of Array.isArray(raw) ? (raw as unknown[]) : []) {
    const { id, name } = (p ?? {}) as Partial<Record<keyof Saved, unknown>>
    if (typeof id !== 'string' || !isOwnPattern(id) || typeof name !== 'string' || !name.trim() || out.some((x) => x.id === id)) continue
    if (out.length < max) out.push({ id, name: name.slice(0, NAME_LENGTH) })
  }
  return out
}
