/** Repainting a thing in one's pockets: one paint, one thing. Pure: pockets in, what came of it out. */

export interface RepaintInventory {
  count(id: string): number
  /** How many were taken. */
  remove(id: string, n: number): number
  /** How many didn't fit. */
  add(id: string, n: number): number
}

export type Repainted = 'done' | 'same' | 'no_paint' | 'missing' | 'full'

/** `from` becomes `to` for one `paint`; unless it is 'done', everything stays as it was. */
export function repaint(inv: RepaintInventory, paint: string, from: string, to: string): Repainted {
  if (from === to) return 'same'
  if (inv.count(from) < 1) return 'missing'
  if (inv.count(paint) < 1) return 'no_paint'
  inv.remove(paint, 1)
  inv.remove(from, 1)
  if (inv.add(to, 1) === 0) return 'done'
  void inv.add(from, 1)
  void inv.add(paint, 1)
  return 'full'
}
