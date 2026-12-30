/**
 * What the credits tell (pure, tested in tests/plugins/lighthouse/credits.test.ts): the island and its keeper, who came to
 * the night of the lighthouse and what they brought, who wrote from afar, what was done together, who made the game.
 */
import type { Guests } from './defs'
import type { NightCfg } from './nightConfig'

export interface Guest {
  id: string
  name: string
  brings: string
}

/** What was done together: a text key and how much of it there is. */
export type Deeds = ReadonlyArray<readonly [text: string, count: number]>

export type Page =
  | { kind: 'title'; island: string; keeper: string }
  | { kind: 'guests'; guests: Guest[] }
  | { kind: 'afar'; guests: Guest[] }
  | { kind: 'deeds'; deeds: Array<{ text: string; count: number }> }
  | { kind: 'author'; name: string }
  | { kind: 'end' }

export interface Told {
  island: string
  keeper: string
  author: string
  guests: Readonly<Guests>
  /** Who they are (null: nobody knows them any more, a mod's neighbour whose mod is gone). */
  about(id: string): Omit<Guest, 'id'> | null
  deeds: Deeds
  /** So many guests on a page at most: turned by hand, it has to fit the screen (none: all on one). */
  perPage?: number
}

export function creditsOf(d: Told): Page[] {
  const of = (how: Guests[string]) =>
    Object.keys(d.guests).flatMap((id): Guest[] => {
      const who = d.guests[id] === how ? d.about(id) : null
      return who ? [{ id, ...who }] : []
    })
  const pages = (kind: 'guests' | 'afar', all: Guest[]): Page[] => {
    const n = d.perPage ?? all.length
    return Array.from({ length: Math.ceil(all.length / (n || 1)) }, (_, i) => ({ kind, guests: all.slice(i * n, (i + 1) * n) }))
  }
  const deeds = d.deeds.filter(([, count]) => count > 0).map(([text, count]) => ({ text, count }))
  return [
    { kind: 'title', island: d.island, keeper: d.keeper },
    ...pages('guests', of('comes')),
    ...pages('afar', of('writes')),
    ...(deeds.length ? [{ kind: 'deeds' as const, deeds }] : []),
    { kind: 'author', name: d.author },
    { kind: 'end' },
  ]
}

/** Seconds a page is on its way over the screen: more for more to read. */
export const secondsOf = (p: Page, c: NightCfg['credits']): number =>
  p.kind === 'guests' || p.kind === 'afar' ? c.page + p.guests.length * c.guest : p.kind === 'deeds' ? c.page + p.deeds.length * c.deed : c.short
