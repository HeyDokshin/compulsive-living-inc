/** Every CSS variable a style reads is defined somewhere, and every one defined is read: a renamed one is not left behind. */
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { SRC, walkTs } from './sources'

const NAME = '--[a-z][a-z0-9-]*'
const text = walkTs(SRC)
  .map((file) => readFileSync(file, 'utf8'))
  .join('\n')
const found = (pattern: string) => new Set([...text.matchAll(new RegExp(pattern, 'g'))].map((m) => m[1]!))
const missing = (from: Set<string>, among: Set<string>) => [...from].filter((name) => !among.has(name)).sort()

// `--x: …` in a sheet, `'--x': …` in a style or a table of them, `setProperty('--x', …)`
const defined = new Set([...found(`(?<![\\w-])(${NAME})['"\`]?\\]?\\s*:`), ...found(`setProperty\\(\\s*['"\`](${NAME})`)])
const used = found(`var\\(\\s*(${NAME})`)
/** Read by a name in the code (`getPropertyValue('--x')`, or a helper over it). */
const asked = found(`\\(\\s*['"\`](${NAME})['"\`]`)

it('finds them (the look of the buttons is there)', () => {
  expect(defined.has('--ui-accent') && used.has('--ui-accent')).toBe(true)
})

it('no style reads a variable nobody defines: only its fallback would ever show', () => {
  expect(missing(used, defined)).toEqual([])
})

it('no variable is defined that nobody reads', () => {
  expect(missing(defined, new Set([...used, ...asked]))).toEqual([])
})
