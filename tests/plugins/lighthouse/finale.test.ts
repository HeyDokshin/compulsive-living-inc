/** The ways to the lighthouse finale: three paths, steps one must take and steps where some of several will do. */
import { readFileSync } from 'node:fs'
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import { chapterState, openChapters, PATHS, type FinaleChapter } from '../../../src/plugins/lighthouse/finale'

const one: FinaleChapter = {
  id: 'f1',
  order: 1,
  need: 1,
  steps: [
    { path: 'exploration', metric: 'finds', count: 4, text: 'a' },
    { path: 'friendship', metric: 'friends', count: 2, text: 'b' },
    { path: 'projects', metric: 'projects', count: 1, text: 'c' },
    { path: 'exploration', metric: 'islets', count: 2, text: 'd', optional: true },
    { path: 'friendship', metric: 'stories', count: 2, text: 'e', optional: true },
  ],
}
const two: FinaleChapter = { id: 'f2', order: 2, need: 0, steps: [{ path: 'projects', metric: 'projects', count: 2, text: 'f' }] }
const must = { finds: 4, friends: 2, projects: 1 }

describe('a chapter of the finale', () => {
  it('counts each step up to what it asks, and no further', () => {
    const s = chapterState(one, { finds: 9, friends: 1 })
    expect(s.steps.map((x) => [x.have, x.done])).toEqual([
      [4, true],
      [1, false],
      [0, false],
      [0, false],
      [0, false],
    ])
    expect(s.ready).toBe(false)
  })

  it('wants every step that is not optional', () => {
    expect(chapterState(one, { ...must, friends: 1, islets: 2, stories: 2 }).ready).toBe(false)
  })

  it('of the optional steps wants only so many: another way will do', () => {
    expect(chapterState(one, must).ready).toBe(false)
    expect(chapterState(one, { ...must, islets: 2 }).ready).toBe(true)
    expect(chapterState(one, { ...must, stories: 2 }).ready).toBe(true)
    expect(chapterState(one, { ...must, stories: 2 }).optional).toEqual({ done: 1, need: 1 })
  })
})

describe('the chapters of the finale', () => {
  it('do not open before the lighthouse story is told', () => {
    expect(openChapters([one, two], { ...must, islets: 2 }, [], false)).toEqual([])
    expect(openChapters([one, two], { ...must, islets: 2 }, [], true)).toEqual(['f1'])
  })

  it('open one after another: the second waits for the first', () => {
    expect(openChapters([two, one], { projects: 2 }, [], true)).toEqual([])
    expect(openChapters([two, one], { ...must, projects: 2, islets: 2 }, [], true)).toEqual(['f1', 'f2'])
  })

  it('stay open whatever happens after (a friend moved away)', () => {
    expect(openChapters([one, two], { finds: 4 }, ['f1'], true)).toEqual(['f1'])
    expect(openChapters([one, two], { projects: 2 }, ['f1'], true)).toEqual(['f1', 'f2'])
  })
})

describe('the finale as the game has it', () => {
  const read = (file: string) => JSON5.parse(readFileSync(`content/${file}`, 'utf8')) as { entries: Array<Record<string, unknown>> }
  const chapters = read('lighthouse/lighthouse.finale.json5').entries as unknown as FinaleChapter[]
  // what the island has of each thing a step may count
  const most: Record<string, number> = {
    finds: read('lighthouse/lighthouse.finds.json5').entries.length,
    islets: read('expeditions/expeditions.places.json5').entries.length,
    routes: read('expeditions/expeditions.places.json5').entries.filter((p) => !p.ticket).length,
    stories: read('stories/stories.arcs.json5').entries.length,
    projects: read('projects/projects.projects.json5').entries.length,
    friends: 10,
    office: 5,
    rating: 10,
  }

  it('is three chapters, each walking all three paths', () => {
    expect(chapters.map((c) => c.order)).toEqual([1, 2, 3])
    for (const c of chapters) expect([...new Set(c.steps.filter((s) => !s.optional).map((s) => s.path))].sort()).toEqual([...PATHS].sort())
  })

  it('never asks for all of a collection: no step wants more than three quarters of what there is', () => {
    for (const c of chapters)
      for (const s of c.steps) {
        expect(most[s.metric], `${c.id}: ${s.metric}`).toBeGreaterThan(0)
        expect(s.count / most[s.metric]!, `${c.id}: ${s.metric}`).toBeLessThanOrEqual(0.75)
      }
  })

  it('leaves a choice among the optional steps, and asks more with each chapter', () => {
    for (const c of chapters) {
      const optional = c.steps.filter((s) => s.optional).length
      expect(c.need).toBeGreaterThan(0)
      expect(c.need).toBeLessThan(optional)
    }
    const ask = (c: FinaleChapter, metric: string) => c.steps.find((s) => s.metric === metric && !s.optional)!.count
    for (const metric of ['finds', 'friends', 'projects']) {
      expect(ask(chapters[1]!, metric)).toBeGreaterThan(ask(chapters[0]!, metric))
      expect(ask(chapters[2]!, metric)).toBeGreaterThan(ask(chapters[1]!, metric))
    }
  })
})
