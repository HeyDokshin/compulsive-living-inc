/** Plugins take steady random numbers from the SDK: none carries a generator of its own. */
import { readFileSync } from 'node:fs'
import { relative } from 'node:path'
import { expect, it } from 'vitest'
import { ROOT, SRC, walkTs } from './sources'

/** The constants of the generators the engine has (an LCG's multiplier, mulberry32's step), however they are written. */
const GENERATOR = /\b(?:1664525|0x6d2b79f5|1831565813)\b/i

it('no plugin or shared module writes its own generator', () => {
  const files = ['plugins', 'shared'].flatMap((dir) => walkTs(`${SRC}/${dir}`))
  expect(files.length).toBeGreaterThan(0)
  const own = files.filter((f) => GENERATOR.test(readFileSync(f, 'utf8'))).map((f) => relative(ROOT, f))
  expect(own).toEqual([])
})
