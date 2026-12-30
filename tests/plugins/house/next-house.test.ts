/** The next house's file is read when the house is ordered, not while one lives in a tent. */
import JSON5 from 'json5'
import { expect, it } from 'vitest'
import { orQuiet } from '../../../src/engine/headless/quiet'
import house from '../../../src/plugins/house'
import { fakeGame } from '../../helpers/fakeApi'
import levelData from '../../../content/house/house.levels.json5?raw'

type Saver = { version: number; save(): unknown; load(d: unknown): void }

function home(state: object) {
  const g = fakeGame()
  const savers: Saver[] = []
  const asked: string[] = []
  Object.assign(g.api, {
    render: orQuiet({ models: { preload: (ids: readonly string[]) => (asked.push(...ids), Promise.resolve()) } }),
    save: { hasData: true, register: (s: Saver) => void savers.push(s) },
    config: { define: (s: { parse(v: unknown): unknown }) => s.parse({}), onChange: () => {} },
    interiors: { current: null, roomAt: () => null, define: () => {}, area: () => ({ x: 0, z: 0, w: 16, d: 16 }) },
  })
  g.load(house as never)
  for (const l of (JSON5.parse(levelData) as { entries: Array<{ id: string }> }).entries) g.registry('house:levels').register(l as never, 'test')
  const saver = savers[0]!
  saver.load({ ...(saver.save() as object), ...state })
  g.spawn({ player: {}, transform: { x: 30, y: 4, z: 30, rotY: 0 } } as never)
  g.spawn({ home: {}, transform: { x: 40, y: 4, z: 40, rotY: 0 } } as never)
  g.events.emit('session:started', {} as never)
  return { g, asked, works: () => g.services['house:works'] as { order(): string } }
}

it('nothing is read for a house nobody ordered', () => {
  expect(home({ level: 0 }).asked).toEqual([])
})

it('the ordered house is read at once, to stand there in the morning', () => {
  const { asked, works } = home({ level: 0, debt: 0 })
  expect(works().order()).toBe('ok')
  expect(asked).toEqual(['house:house_1'])
})

it('and on an island entered while the builders are at it; not for a basement', () => {
  expect(home({ level: 1, readyDay: 5 }).asked).toEqual(['house:house_2'])
  expect(home({ level: 2, readyDay: 5, digging: true }).asked).toEqual([])
})
