/** A price in whistles and things, and whether all of it can be paid (pure; the office and the house share it). */
export interface Cost {
  bells: number
  items: Array<{ item: string; count: number }>
}

/** Can all of a price be paid: 'poor' — too few whistles, 'short' — too few of some thing. */
export function payable(cost: Cost, bells: number, count: (item: string) => number): 'ok' | 'poor' | 'short' {
  if (bells < cost.bells) return 'poor'
  return cost.items.every((it) => count(it.item) >= it.count) ? 'ok' : 'short'
}
