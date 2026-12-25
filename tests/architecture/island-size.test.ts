/**
 * The middle of the island is asked of `api.placement`, which is always the island. `api.world` is the world being
 * played: in a room (a day may begin there, a save may be opened there) its middle is cell 16 of a small room, and
 * what was meant for the plaza went up in the island's corner.
 */
import { readFileSync } from 'node:fs'
import { relative } from 'node:path'
import { expect, it } from 'vitest'
import { ROOT, SRC, walkTs } from './sources'

const WRONG = [
  // half the size of the world being played
  /\bworld\.size[XZ]\s*(?:\/\s*2\b|\*\s*0?\.5\b)/,
  // …or its size anywhere in what `placement` is asked
  /\bplacement\.(?:find|fits|relax|clear|grow)\([^\n]*\bworld\.size[XZ]\b/,
]

/** One line of each way of getting it wrong: what the patterns are there to catch. */
const CAUGHT = [
  'const cx = Math.floor(api.world.sizeX / 2)',
  'const mid = this.api.world.sizeZ * 0.5',
  'const at = api.placement.find({ x: api.world.sizeX - 4, z: 3 }, spec)',
]

const wrong = (line: string) => WRONG.some((re) => re.test(line))

it('knows the middle of the wrong world when it sees one', () => {
  expect(CAUGHT.filter((line) => !wrong(line))).toEqual([])
  expect(WRONG.filter((re) => !CAUGHT.some((line) => re.test(line)))).toEqual([])
  expect(wrong('const at = api.placement.find({ x: api.placement.sizeX / 2, z: api.placement.sizeZ / 2 }, spec)')).toBe(false)
  expect(wrong('for (let x = 0; x < api.world.sizeX; x++)')).toBe(false)
})

it('no plugin takes the middle of the world being played for the middle of the island', () => {
  const found = ['plugins', 'shared']
    .flatMap((dir) => walkTs(`${SRC}/${dir}`))
    .flatMap((f) =>
      readFileSync(f, 'utf8')
        .split('\n')
        .flatMap((line, i) => (wrong(line) ? [`${relative(ROOT, f)}:${i + 1} — use api.placement.sizeX / sizeZ`] : [])),
    )
  expect(found).toEqual([])
})
