/** Community projects: what counts as help, the saved state, the trail's route and the data as shipped. */
import { describe, expect, it } from 'vitest'
import JSON5 from 'json5'
import { contribute, freshProject, helpedBy, loadProject, nextToShow, portions, type Accept, type StageRules } from '../../../src/plugins/projects/logic'
import { besides, keepsWay, layable, planRoute, widen, type Shore } from '../../../src/plugins/projects/route'
import { checkScript } from '../../../src/plugins/scenes/script'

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
    expect(s).toEqual({ started: true, stage: 2, shown: 1, told: 0, given: 4, helpers: ['a'], route: [{ x: 1, z: 2 }] })
    expect(nextToShow(s)).toBe(1)
  })
  it('puts broken data right', () => {
    expect(loadProject(null, [30])).toEqual(freshProject())
    const s = loadProject({ started: true, stage: 9, shown: 12, given: -5, helpers: 'x', route: [{ x: 'a' }, { x: 3, z: 4 }] }, [30])
    expect(s).toEqual({ started: true, stage: 1, shown: 1, told: 0, given: 0, helpers: [], route: [{ x: 3, z: 4 }] })
  })
  it('closes a stage whose goal became smaller than what was given', () => {
    expect(loadProject({ started: true, stage: 0, shown: 0, given: 40 }, [30, 60])).toMatchObject({ stage: 1, shown: 0, given: 0 })
  })
})

const files = import.meta.glob<string>('../../../content/**/*.json5', { query: '?raw', import: 'default', eager: true })
const all = <T>(name: string): T[] =>
  Object.entries(files)
    .filter(([p]) => p.endsWith(`/${name}.json5`))
    .flatMap(([, text]) => {
      const d = JSON5.parse(text) as T[] | { entries?: T[] }
      return Array.isArray(d) ? d : (d.entries ?? [])
    })

describe.each(['projects:shore_trail', 'projects:stars', 'projects:greenhouse', 'projects:pier'])('%s as shipped', (project) => {
  const stages = all<StageRules & { project: string; order: number; build: string }>('projects.stages')
    .filter((s) => s.project === project)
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
  it('has a scene for every stage, with nothing missing in it', () => {
    const scripts = new Map(all<{ id: string }>('scenes.scripts').map((s) => [s.id, s]))
    expect(stages.length).toBeGreaterThan(0)
    for (const st of stages as Array<(typeof stages)[number] & { id: string; scene: string }>) {
      expect(scripts.has(st.scene), st.id).toBe(true)
      expect(checkScript(scripts.get(st.scene) as never), st.scene).toEqual([])
    }
  })
  it('never has only rare things to ask for', () => {
    for (const st of stages) expect(st.accepts.some((a) => ['core:stick', 'core:shell', 'core:wood', 'core:stone'].includes(a.item ?? ''))).toBe(true)
  })
})

/** `s` sand, `x` sand with something on it, `#` grass, anything else water. */
const shoreOf = (rows: string[]): Shore => {
  const at = (x: number, z: number) => rows[z]?.[x] ?? '~'
  return { land: (x, z) => ('sx#'.includes(at(x, z)) ? 8 : null), suitable: (x, z) => 'sx'.includes(at(x, z)), free: (x, z) => 's#'.includes(at(x, z)) }
}
const inRow = (r: { x: number; z: number }[]) => r.every((c, i) => !i || Math.abs(c.x - r[i - 1]!.x) + Math.abs(c.z - r[i - 1]!.z) === 1)

describe('the trail along the beach', () => {
  const beach = shoreOf(['##########', 'ssssssssss', 'ssssxsssss', '~~~~~~~~~~'])
  it('is one unbroken line of free sand, the same every time', () => {
    const r = planRoute(beach, [{ x: 0, z: 1 }], 8)
    expect(r).toHaveLength(8)
    expect(inRow(r)).toBe(true)
    expect(r.every((c) => beach.suitable(c.x, c.z) && beach.free(c.x, c.z))).toBe(true)
    expect(planRoute(beach, [{ x: 0, z: 1 }], 8)).toEqual(r)
  })
  it('prefers a start with room for all of it, else takes the longest there is', () => {
    const two = shoreOf(['sss~ssssss'])
    expect(
      planRoute(
        two,
        [
          { x: 0, z: 0 },
          { x: 4, z: 0 },
        ],
        5,
      ),
    ).toHaveLength(5)
    expect(planRoute(two, [{ x: 0, z: 0 }], 5)).toHaveLength(3)
    expect(planRoute(shoreOf(['###']), [{ x: 0, z: 0 }], 5)).toEqual([])
  })
  it('leaves out cells something was put on since', () => {
    const r = planRoute(shoreOf(['ssss']), [{ x: 0, z: 0 }], 4)
    expect(layable(r, shoreOf(['sxs~']))).toEqual([
      { x: 0, z: 0 },
      { x: 2, z: 0 },
    ])
  })
  it('is two cells wide, and stays on its own level', () => {
    const wide = widen([
      { x: 0, z: 0 },
      { x: 1, z: 0 },
    ])
    expect(wide).toHaveLength(5)
    for (const z of [0, 1]) for (const x of [0, 1]) expect(wide).toContainEqual({ x, z })
    const step: Shore = { land: (_x, z) => (z ? 9 : 8), suitable: () => true, free: () => true }
    expect(layable(wide, step).every((c) => c.z === 0)).toBe(true)
  })
  it('is laid all the same when its first cell was dug up, raised or flooded', () => {
    const route = Array.from({ length: 8 }, (_, x) => ({ x, z: 0 }))
    for (const first of [7, 9, null]) {
      const dug: Shore = { land: (x) => (x ? 8 : first), suitable: () => true, free: (x) => x > 0 || first === 9 }
      expect(layable(route, dug)).toEqual(route.slice(1))
    }
  })
  it('knows where a thing would shut the way', () => {
    const at = (rows: string[], x: number, z: number) => keepsWay({ x, z }, shoreOf(rows), 1)
    expect(at(['sss', 'sss', 'sss'], 1, 1)).toBe(true)
    expect(at(['~~~', 'sss', 'sss'], 1, 1)).toBe(true)
    expect(at(['~~~', '~s~', '~s~'], 1, 1)).toBe(true)
    // a passage one cell wide, straight and round a corner
    expect(at(['xxx', 'sss', '~~~'], 1, 1)).toBe(false)
    expect(at(['xsx', 'xss', '~~~'], 1, 1)).toBe(false)
    // two high steps between its neighbours: no way round there
    const hill: Shore = { land: (x, z) => (z === 2 ? null : z === 0 ? [7, 9, 9][x]! : 8), suitable: () => true, free: () => true }
    expect(keepsWay({ x: 1, z: 1 }, hill, 1)).toBe(false)
  })
  it('puts things beside the trail, where nothing stands', () => {
    const r = planRoute(beach, [{ x: 0, z: 1 }], 8)
    const on = new Set(r.map((c) => `${c.x},${c.z}`))
    const side = besides(r, beach)
    expect(side.length).toBeGreaterThan(0)
    expect(side.some((c) => on.has(`${c.x},${c.z}`) || !beach.free(c.x, c.z))).toBe(false)
  })
})
