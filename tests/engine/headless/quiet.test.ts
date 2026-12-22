/** What a game without a screen has not got answers quietly. */
import { expect, it } from 'vitest'
import { orQuiet, quiet } from '../../../src/engine/headless/quiet'

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the stand-in is anything at all
const q: any = quiet

it('takes calls, reads, writes and `new`, and gives itself back', () => {
  expect(q.scene.add(1).children).toBe(quiet)
  expect(new q.Texture(2).image).toBe(quiet)
  q.name = 'ignored'
  expect(q.name).toBe(quiet)
})

it('is 0 as a number, empty as a list, and brings nothing when awaited', async () => {
  expect(+q.width).toBe(0)
  expect([...q.list]).toEqual([])
  expect(await q.load('a.png')).toBeUndefined()
  expect(await q.load('a.png').then((parts?: { map?: unknown }) => parts?.map ?? 'none')).toBe('none')
})

it('stands in only for what the real thing has not got', () => {
  const game = orQuiet({ seed: 7, double: (n: number) => n * 2 }) as unknown as { seed: number; double(n: number): number; renderer: { render(): unknown } }
  expect(game.seed).toBe(7)
  expect(game.double(4)).toBe(8)
  expect(game.renderer.render()).toBe(quiet)
})
