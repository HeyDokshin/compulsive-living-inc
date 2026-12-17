/** Community projects: what counts as help, the saved state, the trail's route and the data as shipped. */
import { describe, expect, it } from 'vitest'
import JSON5 from 'json5'
import { contribute, freshProject, helpedBy, loadProject, nextToShow, portions, type Accept, type StageRules } from '../src/plugins/projects/logic'

const wood: Accept = { do: 'item', item: 'core:wood', per: 1, worth: 3 }
const bells: Accept = { do: 'bells', per: 100, worth: 2 }
const talk: Accept = { do: 'talk', per: 1, worth: 10 }
const stage: StageRules = { need: 30, accepts: [wood, bells, talk] }
const started = () => ({ ...freshProject(), started: true })

describe('project contributions', () => {
  it('takes no more than the stage needs', () => {
    const s = started()
    expect(portions(s, stage, wood, 99)).toBe(10)
    expect(portions(s, stage, bells, 250)).toBe(2)
    s.given = 29
    expect(portions(s, stage, wood, 99)).toBe(1)
    expect(portions(freshProject(), stage, wood, 99)).toBe(0)
  })
  it('mixes kinds and starts the next stage from nothing', () => {
    const s = started()
    expect(contribute(s, stage, wood, 5)).toBe(false)
    expect(helpedBy(s, stage, 'villagers:a')).toBe('counted')
    expect(contribute(s, stage, bells, 3)).toBe(true)
    expect(s).toMatchObject({ stage: 1, shown: 0, given: 0, helpers: [] })
    expect(nextToShow(s)).toBe(0)
  })
  it('counts each neighbour once per stage, and only where talking counts', () => {
    const s = started()
    expect(helpedBy(s, stage, 'villagers:a')).toBe('counted')
    expect(helpedBy(s, stage, 'villagers:a')).toBeNull()
    expect(helpedBy(s, { need: 30, accepts: [wood] }, 'villagers:b')).toBeNull()
    expect(helpedBy(freshProject(), stage, 'villagers:a')).toBeNull()
  })
})

describe('project saves', () => {
  it('keeps a filled stage that was not shown yet', () => {
    const s = loadProject({ started: true, stage: 2, shown: 1, given: 4, helpers: ['a', 'a'], route: [{ x: 1, z: 2 }] }, [30, 60, 60, 30])
    expect(s).toEqual({ started: true, stage: 2, shown: 1, given: 4, helpers: ['a'], route: [{ x: 1, z: 2 }] })
    expect(nextToShow(s)).toBe(1)
  })
  it('puts broken data right', () => {
    expect(loadProject(null, [30])).toEqual(freshProject())
    const s = loadProject({ started: true, stage: 9, shown: 12, given: -5, helpers: 'x', route: [{ x: 'a' }, { x: 3, z: 4 }] }, [30])
    expect(s).toEqual({ started: true, stage: 1, shown: 1, given: 0, helpers: [], route: [{ x: 3, z: 4 }] })
  })
  it('closes a stage whose goal became smaller than what was given', () => {
    expect(loadProject({ started: true, stage: 0, shown: 0, given: 40 }, [30, 60])).toMatchObject({ stage: 1, shown: 0, given: 0 })
  })
})

const files = import.meta.glob<string>('../content/**/*.json5', { query: '?raw', import: 'default', eager: true })
const all = <T>(name: string): T[] =>
  Object.entries(files)
    .filter(([p]) => p.endsWith(`/${name}.json5`))
    .flatMap(([, text]) => {
      const d = JSON5.parse(text) as T[] | { entries?: T[] }
      return Array.isArray(d) ? d : (d.entries ?? [])
    })

describe('the shoreline trail as shipped', () => {
  const stages = all<StageRules & { project: string; order: number; build: string }>('projects.stages')
    .filter((s) => s.project === 'projects:shore_trail')
    .sort((a, b) => a.order - b.order)
  it('has four stages, in the order they are built', () => {
    expect(stages.map((s) => s.build)).toEqual(['markers', 'deck', 'furnish', 'open'])
  })
  it('lets any one kind of help fill a stage, with three neighbours at least', () => {
    for (const st of stages) {
      expect(st.accepts.length).toBeGreaterThanOrEqual(3)
      for (const a of st.accepts) {
        const s = started()
        if (a.do === 'talk') for (const id of ['a', 'b', 'c']) helpedBy(s, st, id)
        else contribute(s, st, a, portions(s, st, a, 1e6))
        expect(s.stage, `${st.build}: ${a.item ?? a.do}`).toBe(1)
      }
    }
  })
  it('never has only rare things to ask for', () => {
    for (const st of stages) expect(st.accepts.some((a) => ['core:stick', 'core:shell', 'core:wood', 'core:stone'].includes(a.item ?? ''))).toBe(true)
  })
})
