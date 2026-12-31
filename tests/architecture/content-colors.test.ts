/** A colour of the content is one: three digits or six. A letter too many is black to the renderer, with a line in the console nobody reads. */
import { readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { expect, it } from 'vitest'
import { ROOT, walk } from './sources'

it('every colour of the content is three digits or six', () => {
  let seen = 0
  const broken: string[] = []
  for (const path of walk(resolve(ROOT, 'content'), /\.json5$/))
    // (a tag, `#core:fruits`, has a colon in it)
    for (const [, digits] of readFileSync(path, 'utf8').matchAll(/['"]#([\w-]*)['"]/g)) {
      seen++
      if (!/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(digits!)) broken.push(`${relative(ROOT, path)}: #${digits}`)
    }
  expect(seen).toBeGreaterThan(5000)
  expect(broken).toEqual([])
})
