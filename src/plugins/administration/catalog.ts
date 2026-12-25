/**
 * The office's catalogue, pure (tested in tests/plugins/administration/catalog.test.ts): a page is a
 * tag's worth of things, as many as the office's level gives, the same every day on one island;
 * what is ordered comes the next morning.
 */
import { seededRandom, type RegistryEntry } from '@sdk'

export interface CatalogDef extends RegistryEntry {
  /** A string key. */
  title: string
  tag: string
  /** Tags of things it never holds. */
  exclude: string[]
  /** How many things it holds at each of the office's five levels (0: all there are, −1: closed). */
  counts: number[]
  markup: number
  order: number
}

export interface Order {
  item: string
  /** The day it was ordered. */
  day: number
}

/** How many things the page holds at a level (0: all), or null while it is closed. */
export function pageCount(def: CatalogDef, level: number): number | null {
  const n = def.counts[Math.min(level, def.counts.length) - 1] ?? -1
  return n < 0 ? null : n
}

function hash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

/** The page's things: `count` of the pool (0: all, sorted), in an order of the island's own that a bigger count only adds to. */
export function pageOf(pool: readonly string[], count: number, seed: number, id: string): string[] {
  const all = [...pool].sort()
  if (count === 0) return all
  const rand = seededRandom((seed ^ hash(id)) >>> 0)
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[all[i], all[j]] = [all[j]!, all[i]!]
  }
  return all.slice(0, count)
}

export function priceOf(price: number, markup: number): number {
  return Math.max(1, Math.round(price * markup))
}

/** What comes this morning (ordered on an earlier day) and what waits: for the next one, also if the date was set back since. */
export function arrivals(orders: readonly Order[], day: number): { come: Order[]; wait: Order[] } {
  return { come: orders.filter((o) => o.day < day), wait: orders.filter((o) => o.day >= day).map((o) => ({ ...o, day })) }
}
