/**
 * Who plays is asked of the API (`api.entities.player()`), not found anew by each plugin: a query spread into
 * an array, or walked to its first entity. A query of players is still right for whoever means all of them.
 */
import { readFileSync } from 'node:fs'
import { relative } from 'node:path'
import { expect, it } from 'vitest'
import { ROOT, SRC, walkTs } from './sources'

const FIRST = [
  /\[\.\.\.api\.entities\.query\('player'[^)]*\)\]\[0\]/,
  /for \(const \w+ of api\.entities\.query\('player', 'transform'\)\) return \w+\b/,
  /for \(const \w+ of players\) return \w+\b/,
  /\[\.\.\.players\]\[0\]/,
]

it('no plugin looks the player up by hand', () => {
  const found: string[] = []
  for (const dir of ['plugins', 'shared']) {
    for (const f of walkTs(`${SRC}/${dir}`)) {
      const text = readFileSync(f, 'utf8')
      if (FIRST.some((re) => re.test(text))) found.push(`${relative(ROOT, f)} — use api.entities.player()`)
    }
  }
  expect(found).toEqual([])
})
