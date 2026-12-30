/** The lighthouse story asks for things that can be done only once or gathered to the last: it goes on all the same. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import { clock, goInto, having, headlessIsland, hold, reload, reloadWith, savedOf, service } from '../helpers/headlessIsland'
import type { Saved } from '../../src/plugins/lighthouse'
import quests from '../../content/lighthouse/lighthouse.quests.json5?raw'
import JSON5 from 'json5'

beforeEach(() => clock(2026, 5, 1))
afterEach(() => void vi.useRealTimers())

/** The quests of the story itself: those of the finale come after it and are left to the player. */
const ORDER = (JSON5.parse(quests) as { entries: Array<{ id: string; chapter: string }> }).entries
  .filter((q) => q.chapter.startsWith('lighthouse:c'))
  .map((q) => q.id)
const command = (g: HeadlessGame, name: string, ...args: string[]) =>
  g.commands
    .all()
    .find((c) => c.name === name)!
    .run(args, g as never)
const story = (g: HeadlessGame) => savedOf<Saved>(g, 'lighthouse').story
/** The story told as far as this quest. */
const upTo = (g: HeadlessGame, quest: string) =>
  reloadWith(g, 'lighthouse', { story: { ...story(g), started: true, done: ORDER.slice(0, ORDER.indexOf(quest)), scenes: [] } })
/** A second of the picture: the story looks at the island every half of one. */
const look = (g: HeadlessGame) => g.scheduler.run('frame', { dt: 1, alpha: 1 } as never)
const shells = (g: HeadlessGame) => having(g, 'item').filter((e) => e.item!.id === 'core:shell')

describe('a gift to the museum', () => {
  it('made before it was asked for counts: with all given there is nothing left to give', async () => {
    const g = await headlessIsland()
    await upTo(g, 'lighthouse:donate')
    look(g)
    expect(story(g).done).not.toContain('lighthouse:donate')
    command(g, 'museum', 'all')
    expect(service(g, 'museum:donations').full()).toBe(true)
    look(g)
    expect(story(g).done).toContain('lighthouse:donate')
    expect(story(g).done).not.toContain('lighthouse:invite')
  }, 60_000)

  it('is no task of the day once the museum has everything', async () => {
    const g = await headlessIsland()
    const asked = () => {
      let n = 0
      for (let d = 0; d < 60; d++) {
        g.days(1)
        n += savedOf<{ tasks: Array<{ id: string }> }>(g, 'quests').tasks.filter((t) => t.id === 'quests:donate').length
      }
      return n
    }
    expect(asked()).toBeGreaterThan(0)
    command(g, 'museum', 'all')
    expect(asked()).toBe(0)
  }, 60_000)
})

describe('shells', () => {
  it('in the pockets already count for the lens', async () => {
    const g = await headlessIsland()
    await upTo(g, 'lighthouse:shells')
    hold(g, 'core:shell', 4)
    look(g)
    expect(story(g).progress['lighthouse:shells']).toBe(4)
    hold(g, 'core:shell', 6)
    look(g)
    expect(story(g).done).toContain('lighthouse:shells')
  }, 60_000)

  it('come back with the tide day by day, no more than there were, and once for a date', async () => {
    const g = await headlessIsland()
    const first = shells(g).length
    expect(first).toBeGreaterThan(6)
    g.days(1)
    expect(shells(g).length).toBe(first)
    for (const e of shells(g)) g.entities.despawn(e)
    g.days(1)
    const day = shells(g).length
    expect(day).toBeGreaterThan(3)
    expect(day).toBeLessThan(first)
    g.time.setDate(g.time.now().year, g.time.now().month, g.time.now().day - 1)
    g.tick(2)
    expect(shells(g).length).toBe(day)
    g.days(9)
    expect(shells(g).length).toBe(first)
  }, 60_000)

  it('leave one day in the save, not a line for each: loaded again on the same day the sea brings no more', async () => {
    const g = await headlessIsland()
    for (const e of shells(g)) g.entities.despawn(e)
    g.days(1)
    const day = shells(g).length
    for (const e of shells(g).slice(0, 3)) g.entities.despawn(e)
    await reload(g)
    expect(shells(g).length).toBe(day - 3)
    expect(g.time.save().claims.filter((c) => c.includes('tide'))).toEqual([])
  }, 60_000)

  it('wait for one to come out, when the day begins in a room', async () => {
    const g = await headlessIsland()
    for (const e of shells(g)) g.entities.despawn(e)
    goInto(g, 'house:home')
    g.days(1)
    expect(shells(g)).toHaveLength(0)
    goInto(g, null)
    expect(shells(g).length).toBeGreaterThan(3)
  }, 60_000)
})

describe('atlas all', () => {
  it('tells the story to its end from anywhere, with every page, and only the last scene', async () => {
    const g = await headlessIsland()
    const bells = () => savedOf<{ bells: number }>(g, 'economy').bells
    const before = bells()
    goInto(g, 'house:home')
    expect(command(g, 'atlas', 'all')).toContain(`${ORDER.length}/${ORDER.length} · finds 12/12`)
    expect(story(g).scenes).toEqual(['lighthouse:c4_end'])
    for (const what of ['atlas', 'hints', 'tower', 'light', 'ferry'] as const) expect(service(g, 'lighthouse:story').has(what)).toBe(true)
    expect(bells()).toBeGreaterThanOrEqual(before + 15_000)
    // the tower is whole once one is out, one of it, and no stakes are left
    goInto(g, null)
    expect(having(g, 'lighthouse').map((e) => e.model!.ref)).toEqual(['lighthouse:tower'])
    expect(having(g, 'storyFind')).toHaveLength(0)
    // once more changes nothing
    const paid = bells()
    command(g, 'atlas', 'all')
    expect(bells()).toBe(paid)
  }, 60_000)
})

describe('the rest of what the story asks for', () => {
  it('there is a fish and a bug to catch on an ordinary island in any month, by day and in the evening', async () => {
    const g = await headlessIsland()
    const catalog = service(g, 'collection:catalog')
    const none: string[] = []
    for (let month = 0; month < 12; month++) {
      for (const hour of [9, 14, 20]) {
        g.time.setDate(2027, month, 15)
        g.time.shift((hour - g.time.now().hour) * 3_600_000)
        // (those of the far islets are named by their islet: `expeditions:caves`)
        for (const kind of ['fish', 'bug'] as const)
          if (!catalog.available(kind).some((s) => s.place.some((p) => !p.includes(':')))) none.push(`${kind} in month ${month + 1} at ${hour}`)
      }
    }
    expect(none).toEqual([])
  }, 60_000)

  it('every island has the tower and stakes enough for the story and its finale', async () => {
    for (const seed of [1, 7, 42, 4242]) {
      const g = await headlessIsland(seed)
      command(g, 'lighthouse', 'start')
      expect(having(g, 'lighthouse'), `the tower of ${seed}`).toHaveLength(1)
      expect(having(g, 'storyFind').length, `stakes of ${seed}`).toBeGreaterThanOrEqual(9)
    }
  }, 120_000)
})
