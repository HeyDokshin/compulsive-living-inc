/** What `npm run shots -- --only …` is asked for by a name it has not got is told, not passed over in silence. */
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { ROWS } from '../../tools/castRows.mjs'
import { unknownNames } from '../../tools/shotNames.mjs'

const source = readFileSync('tools/shots.mjs', 'utf8') + Object.keys(ROWS).map((name) => `'${name}'`)

it('knows a name written whole, and one with a part filled in', () => {
  const some = "await snap('coast', at)\nif (want(`windows-${i}-night`)) snap(`${x}`, `${a}-${b}`)"
  expect(unknownNames(['coast', 'windows-2-night', 'coasts', 'windows-night', 'anything'], some)).toEqual(['coasts', 'windows-night', 'anything'])
})

it('every picture the docs name is one the tool can take', () => {
  const docs = ['07-graphics', '20-visual-rules'].map((f) => readFileSync(`docs/${f}.md`, 'utf8')).join()
  const named = [...docs.matchAll(/shots\.mjs --only ([\w,-]+\w)(?=`)/g)].flatMap((m) => m[1]!.split(','))
  expect(named.length).toBeGreaterThan(20)
  expect(unknownNames([...named, ...Object.keys(ROWS)], source)).toEqual([])
})

it('tells of a name nobody has', () => {
  expect(unknownNames(['shop', 'craft-kiln-talk', 'figure-non', '29-cast-2-back', '11-interior-shop-l5'], source)).toEqual(['shop', 'figure-non'])
})
