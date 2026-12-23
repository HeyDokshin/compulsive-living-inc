/**
 * The island office's rules, pure (tested in tests/plugins/administration/administration.test.ts): its
 * levels come one after another, and each is paid for in parts — whistles and things, never more
 * than is wanted.
 */
import type { RegistryEntry } from '@sdk'
import type { Order } from './catalog'

export interface LevelDef extends RegistryEntry {
  /** 2…5 (the office starts at 1). */
  level: number
  bells: number
  items: Array<{ item: string; count: number }>
  /** What it opens is not in the game yet: shown, but takes nothing. */
  soon: boolean
}

/** What was brought towards the next level. */
export interface Fund {
  bells: number
  items: Record<string, number>
}

export interface OfficeState {
  level: number
  fund: Fund
  /** Whose home the plot marker in the player's pockets moves. */
  marker: string | null
  /** What was ordered from the catalogue and has not come yet. */
  orders: Order[]
  /** The big shovel of the third level was sent (or its owner had one). */
  shovel: boolean
  /** The home computer of the fifth level was sent. */
  computer: boolean
}

export const noFund = (): Fund => ({ bells: 0, items: {} })

export function nextLevel(levels: readonly LevelDef[], level: number): LevelDef | null {
  return levels.find((l) => l.level === level + 1) ?? null
}

/** What the level still wants. */
export function left(def: LevelDef, fund: Fund): { bells: number; items: Array<{ item: string; count: number }> } {
  return {
    bells: Math.max(0, def.bells - fund.bells),
    items: def.items.map((it) => ({ item: it.item, count: Math.max(0, it.count - (fund.items[it.item] ?? 0)) })).filter((it) => it.count > 0),
  }
}

export function funded(def: LevelDef, fund: Fund): boolean {
  const l = left(def, fund)
  return !def.soon && l.bells === 0 && l.items.length === 0
}

/** Bring whistles or things: the fund with what was taken of them (`took`; the rest stays with the giver). */
export function give(def: LevelDef, fund: Fund, gift: { bells: number } | { item: string; count: number }): { fund: Fund; took: number } {
  if (def.soon) return { fund, took: 0 }
  const want = left(def, fund)
  if ('bells' in gift) {
    const took = Math.max(0, Math.min(Math.floor(gift.bells), want.bells))
    return { fund: { ...fund, bells: fund.bells + took }, took }
  }
  const took = Math.max(0, Math.min(Math.floor(gift.count), want.items.find((it) => it.item === gift.item)?.count ?? 0))
  return { fund: took ? { ...fund, items: { ...fund.items, [gift.item]: (fund.items[gift.item] ?? 0) + took } } : fund, took }
}

/** The office as saved; what is missing or broken starts anew. */
export function loadOffice(d: unknown): OfficeState {
  const s = (d ?? {}) as Partial<Record<keyof OfficeState, unknown>>
  const f = (s.fund ?? {}) as Partial<Record<keyof Fund, unknown>>
  const whole = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0
  const items = Object.entries((f.items ?? {}) as Record<string, unknown>)
  const sound = whole(s.level) && s.level >= 1 && whole(f.bells) && items.every(([, n]) => whole(n))
  const orders = Array.isArray(s.orders) ? (s.orders as unknown[]) : []
  return {
    level: sound ? (s.level as number) : 1,
    fund: sound ? { bells: f.bells as number, items: Object.fromEntries(items) as Record<string, number> } : noFund(),
    marker: sound && typeof s.marker === 'string' ? s.marker : null,
    orders: orders.flatMap((o) => {
      const { item, day } = (o ?? {}) as Partial<Record<keyof Order, unknown>>
      return typeof item === 'string' && whole(day) ? [{ item, day }] : []
    }),
    shovel: s.shovel === true,
    computer: s.computer === true,
  }
}

/** A price in whistles and things. */
export interface Cost {
  bells: number
  items: Array<{ item: string; count: number }>
}

/** Can all of a price be paid: 'poor' — too few whistles, 'short' — too few of some thing. */
export function payable(cost: Cost, bells: number, count: (item: string) => number): 'ok' | 'poor' | 'short' {
  if (bells < cost.bells) return 'poor'
  return cost.items.every((it) => count(it.item) >= it.count) ? 'ok' : 'short'
}
