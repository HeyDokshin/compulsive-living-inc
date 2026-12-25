/** What hangs on the island board: the day's tasks, those done, what is being built. */
import { readFileSync } from 'node:fs'
import JSON5 from 'json5'
import { expect, it } from 'vitest'
import { boardPalette } from '../../../src/plugins/quests/notices'

const task = (id: string, done = false) => ({ id, done, goal: 2, progress: done ? 2 : 0 })
const noteOf = (id: string) => `note:${id}`

it('has a paper for each task, a leaf on those done, and no more papers than that', () => {
  const on = boardPalette([task('a'), task('b', true)], noteOf, 0)
  expect([1, 2, 3, 4, 5, 6].map((i) => on[`quests:paper_${i}`])).toEqual(['note:a', 'note:b', '', '', '', ''])
  // (an empty string takes a leaf away)
  expect([1, 2, 3].map((i) => on[`quests:done_${i}`])).toEqual(['', undefined, ''])
})

it('tells of what is paid for and goes up in the morning, where there is room', () => {
  expect(boardPalette([task('a')], noteOf, 1)['quests:paper_2']).toBe('quests:note_build')
  const full = boardPalette(
    Array.from({ length: 8 }, (_, i) => task(String(i))),
    noteOf,
    1,
  )
  expect(Object.values(full)).not.toContain('quests:note_build')
})

it('has a picture for every task of the game', () => {
  const read = (file: string) => JSON5.parse(readFileSync(`content/quests/${file}.json5`, 'utf8'))
  const drawn = new Set((read('drawings') as Array<{ id: string }>).map((d) => d.id))
  const { entries } = read('quests.tasks') as { entries: Array<{ id: string; note?: string }> }
  expect(entries.filter((q) => !q.note || !drawn.has(q.note)).map((q) => q.id)).toEqual([])
})
