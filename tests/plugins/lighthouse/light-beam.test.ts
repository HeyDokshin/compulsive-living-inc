/** The restored lighthouse shines from the sunset on, whenever the weather says it is. */
import JSON5 from 'json5'
import { expect, it } from 'vitest'
import lighthouse from '../../../src/plugins/lighthouse'
import { EVEN, ISLAND, sunlit, WINTER, type Sun } from '../../helpers/sunlit'
import chapterData from '../../../content/lighthouse/lighthouse.chapters.json5?raw'
import questData from '../../../content/lighthouse/lighthouse.quests.json5?raw'

const entries = (raw: string) => (JSON5.parse(raw) as { entries: Array<{ id: string }> }).entries

/** Is the beam drawn at an hour, on an island whose lighthouse story is told? */
function shines(hour: number, sun: Sun): boolean {
  const { g, systems, drawn } = sunlit(hour, sun)
  let load = (_d: unknown) => {}
  Object.assign(g.api, { save: { hasData: true, register: (s: { load(d: unknown): void }) => void (load = s.load) } })
  g.load(lighthouse as never)
  for (const c of entries(chapterData)) g.registry('lighthouse:chapters').register(c as never, 'test')
  for (const q of entries(questData)) g.registry('lighthouse:quests').register(q as never, 'test')
  load({ story: { started: true, done: entries(questData).map((q) => q.id) }, sites: { lighthouse: { x: 10, y: 5, z: 10 }, finds: {} }, finale: [] })
  for (let i = 0; i < 20; i++) systems.light!({ dt: 0.1 })
  return drawn.some((o) => o.name === 'lighthouse:light' && o.visible)
}

it('by the sun, not by the clock', () => {
  expect(shines(12, EVEN)).toBe(false)
  expect(shines(23, EVEN)).toBe(true)
  expect(shines(17, WINTER)).toBe(true)
  expect(shines(19, ISLAND)).toBe(false)
  expect(shines(21, ISLAND)).toBe(true)
})
