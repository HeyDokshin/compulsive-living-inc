/** A window on its way out has no animation that follows a scroll: Safari keeps what is taken away with one for ever. */
import { readdirSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const css = readdirSync('src/engine/ui')
  .filter((f) => /css\.ts$/i.test(f))
  .map((f) => readFileSync(`src/engine/ui/${f}`, 'utf8'))
  .join('\n')

it('every part that fades by its scroll is told to stop when its window leaves', () => {
  const following = [...css.matchAll(/([^{}]+)\{[^{}]*scroll\(self\)[^{}]*\}/g)].flatMap((m) =>
    m[1]!
      .replace(/\/\*[^]*?\*\//g, '')
      .split(',')
      .map((s) => s.trim().replace(/^\.cl-sheet /, '')),
  )
  expect(following).toContain('.cl-fades')
  const stopped = /\.cl-backdrop\.leaving :is\(([^)]*)\) \{ animation: none; \}/.exec(css)?.[1]?.split(', ')
  expect(following.filter((s) => !stopped?.includes(s))).toEqual([])
})
