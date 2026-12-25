/** The island's date set back in the settings: what was ordered still comes, and days lived already give nothing anew. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import { clock, goInto, having, headlessIsland, reloadWith, savedOf, service } from '../helpers/headlessIsland'

const DAY = 86_400_000
beforeEach(() => clock(2026, 5, 1))
afterEach(() => void vi.useRealTimers())

describe('ordered before the date was set back, it is there the next morning', () => {
  it('the next house', async () => {
    const g = await headlessIsland()
    await reloadWith(g, 'house', { level: 1 })
    const works = () => service(g, 'house:works')
    const ordered = works().next()!.name
    expect(works().order()).toBe('ok')
    g.time.setDate(2026, 3, 1)
    expect(works().next()!.name).toBe(ordered)
    g.days(1, 5)
    expect(works().next()?.name).not.toBe(ordered)
  }, 60_000)

  it('a thing from the office catalogue', async () => {
    const g = await headlessIsland()
    await reloadWith(g, 'administration', { orders: [{ item: 'core:shell', day: g.time.now().dayIndex }] })
    g.time.setDate(2026, 3, 1)
    expect(savedOf<{ orders: unknown[] }>(g, 'administration').orders).toHaveLength(1)
    g.days(1, 5)
    expect(savedOf<{ orders: unknown[] }>(g, 'administration').orders).toHaveLength(0)
  }, 60_000)

  it('the fountain on the plaza', async () => {
    const g = await headlessIsland()
    await reloadWith(g, 'quests', { projects: { 'quests:fountain': { state: 'funded', day: g.time.now().dayIndex + 1 } } })
    g.time.setDate(2026, 3, 1)
    expect(having(g, 'fountain')).toHaveLength(0)
    g.days(1, 5)
    expect(having(g, 'fountain')).toHaveLength(1)
  }, 60_000)
})

describe('weeds', () => {
  const pullAll = (g: HeadlessGame) => {
    const all = having(g, 'weed')
    for (const e of all) g.entities.despawn(e)
    return all.length
  }

  it('do not grow anew on days lived already, on the island or in a room', async () => {
    const g = await headlessIsland()
    g.days(3, 5)
    expect(pullAll(g)).toBeGreaterThan(0)
    for (const by of [-1, 1, -2, 2]) {
      g.time.shift(by * DAY)
      expect(pullAll(g)).toBe(0)
    }
    goInto(g, 'house:home')
    g.time.shift(-DAY)
    g.time.shift(DAY)
    goInto(g, null)
    expect(pullAll(g)).toBe(0)
  }, 60_000)

  it('of a new day spent in a room grow on the way out', async () => {
    const g = await headlessIsland()
    pullAll(g)
    goInto(g, 'house:home')
    g.days(1, 5)
    goInto(g, null)
    expect(pullAll(g)).toBeGreaterThan(0)
  }, 60_000)
})
