/**
 * Who plays is asked of the API (`api.entities.player()`), not found anew by each plugin: a query spread into
 * an array, or walked to its first entity. A query of players is still right for whoever means all of them.
 */
import { readFileSync } from 'node:fs'
import { relative } from 'node:path'
import { expect, it } from 'vitest'
import { ROOT, SRC, walkTs } from './sources'

const FIRST = [
  /\[\.\.\.api\.entities\.query\([^)]*'player'[^)]*\)\]\[0\]/,
  /api\.entities\.query\('player'[^)]*\)\.first\b/,
  /for \(const \w+ of api\.entities\.query\('player'[^)]*\)\) return \w+\b/,
  /for \(const \w+ of players\) return \w+\b/,
  /\[\.\.\.players\]\[0\]/,
]

/** Lookups that are meant: `file → why`. */
const MEANT: Record<string, string> = {
  'src/plugins/items/index.tsx': 'whoever the config says is given the kit (`giveTo`), not the player as such',
  'src/plugins/player/index.tsx': 'the player before they stand anywhere: `api.entities.player()` asks for a transform',
  'src/plugins/wardrobe/player.ts': 'the player once they have a model to dress',
}

/** One line of each way of looking the player up by hand: what the patterns are there to catch. */
const BY_HAND = [
  "const me = [...api.entities.query('player', 'transform')][0]",
  "const me = [...api.entities.query(cfg.who as 'player', 'inventory')][0]",
  "const me = api.entities.query('player', 'transform').first",
  "for (const e of api.entities.query('player')) return e",
  "for (const e of api.entities.query('player', 'model')) return e",
  'for (const p of players) return p',
  'const me = [...players][0]',
]

const byHand = (text: string) => FIRST.some((re) => re.test(text))
const found = ['plugins', 'shared']
  .flatMap((dir) => walkTs(`${SRC}/${dir}`))
  .filter((f) => byHand(readFileSync(f, 'utf8')))
  .map((f) => relative(ROOT, f).split('\\').join('/'))

it('knows a lookup by hand when it sees one, and a query of all players when it is one', () => {
  expect(BY_HAND.filter((line) => !byHand(line))).toEqual([])
  expect(FIRST.filter((re) => !BY_HAND.some((line) => re.test(line)))).toEqual([])
  expect(byHand("for (const e of api.entities.query('player')) e.energy = 0")).toBe(false)
})

it('no plugin looks the player up by hand', () => {
  expect(found.filter((f) => !MEANT[f]).map((f) => `${f} — use api.entities.player()`)).toEqual([])
})

it('keeps the list of lookups that are meant true', () => {
  expect(Object.keys(MEANT).filter((f) => !found.includes(f))).toEqual([])
})
