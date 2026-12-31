/** The restored lighthouse shines from the sunset on, whenever the weather says it is. */
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import lighthouse from '../../../src/plugins/lighthouse'
import { beamLeft } from '../../../src/plugins/lighthouse/light'
import { EVEN, ISLAND, sunlit, WINTER, type Sun } from '../../helpers/sunlit'
import chapterData from '../../../content/lighthouse/lighthouse.chapters.json5?raw'
import questData from '../../../content/lighthouse/lighthouse.quests.json5?raw'

const entries = (raw: string) => (JSON5.parse(raw) as { entries: Array<{ id: string }> }).entries

/** The lighthouse at an hour, its story told but for the quests in `left`. */
function lit(hour: number, sun: Sun, left: string[] = []) {
  const { g, systems, drawn } = sunlit(hour, sun)
  type Saver = { save(): { story: { done: string[]; scenes: string[] } }; load(d: unknown): void }
  let saver!: Saver
  Object.assign(g.api, { save: { hasData: true, register: (s: Saver) => void (saver = s) } })
  g.load(lighthouse as never)
  for (const c of entries(chapterData)) g.registry('lighthouse:chapters').register(c as never, 'test')
  for (const q of entries(questData)) g.registry('lighthouse:quests').register(q as never, 'test')
  const done = entries(questData)
    .map((q) => q.id)
    .filter((id) => !left.includes(id))
  saver.load({ story: { started: true, done }, sites: { lighthouse: { x: 10, y: 5, z: 10 }, finds: {} }, finale: [] })
  return {
    story: () => saver.save().story,
    /** The player comes up to the lighthouse and has a word there. */
    come: () => g.act('lighthouse:talk', { actor: g.player(4) }),
    /** Is the beam drawn? */
    shines: () => {
      for (let i = 0; i < 20; i++) systems.light!({ dt: 0.1 })
      return drawn.some((o) => o.name === 'lighthouse:light' && o.visible)
    },
  }
}
const shines = (hour: number, sun: Sun) => lit(hour, sun).shines()

it('by the sun, not by the clock', () => {
  expect(shines(12, EVEN)).toBe(false)
  expect(shines(23, EVEN)).toBe(true)
  expect(shines(17, WINTER)).toBe(true)
  expect(shines(19, ISLAND)).toBe(false)
  expect(shines(21, ISLAND)).toBe(true)
})

it.each([
  ['an island without a forecast', ISLAND, 18.5, 20.5],
  ['a day in December', WINTER, 15.5, 16.5],
])('the last quest is done once it is dark, and the lamp is lit there and then: %s', (_day, sun, early, late) => {
  const evening = 'lighthouse:evening'
  const before = lit(early, sun, [evening])
  before.come()
  expect(before.story().done).not.toContain(evening)
  expect(before.shines()).toBe(false)

  const after = lit(late, sun, [evening])
  expect(after.shines()).toBe(false)
  after.come()
  expect(after.story().done).toContain(evening)
  expect(after.story().scenes).toContain('lighthouse:c4_end')
  expect(after.shines()).toBe(true)
})

describe('a beam over the camera', () => {
  const east = { x: 1, y: 0, z: 0 }
  const left = (x: number, y: number, z: number) => beamLeft(x, y, z, east, 22, 6)
  it('is gone where the camera is in it, and whole well away from it', () => {
    expect(left(11, 0, 0)).toBe(0)
    expect(left(21, 2, 0)).toBe(0)
    expect(left(11, 12, 0)).toBe(1)
    expect(left(0, 12, 0)).toBe(1)
  })
  it('goes pale little by little as it comes nearer', () => {
    const near = [12, 6, 4, 2, 1].map((z) => left(11, 0, z))
    expect(near).toEqual([...near].sort((a, b) => b - a))
    expect(near[2]).toBeGreaterThan(0)
    expect(near[2]).toBeLessThan(1)
  })
  it('does not mind one behind the lamp, or beyond its end', () => {
    expect(left(-9, 0, 0)).toBe(1)
    expect(left(40, 0, 0)).toBe(1)
  })
})
