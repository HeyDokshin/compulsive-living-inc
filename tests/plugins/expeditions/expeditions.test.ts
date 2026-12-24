import { describe, expect, it } from 'vitest'
import { landBy, layout, reachable, spread, spreadAll, Top, treeSites, type Pt, type Shape } from '../../../src/plugins/expeditions/gen'
import { boarding, freshProgress, goalOpen, loadProgress, putRight, touch } from '../../../src/plugins/expeditions/progress'
import { repoJson5 } from '../../helpers/content'

const SHAPES: Shape[] = ['caves', 'cape', 'spring']

describe('expedition islets', () => {
  for (const shape of SHAPES)
    it(`${shape}: the same every visit, with a way from the landing to the goal`, () => {
      const a = layout(shape, 1234, 44, 44)
      const b = layout(shape, 1234, 44, 44)
      expect(Array.from(a.top)).toEqual(Array.from(b.top))
      expect(a.top[a.dock.x + a.dock.z * a.w]).toBe(Top.Planks)
      expect(a.top[a.shore.x + a.shore.z * a.w]).not.toBe(Top.Water)
      expect(reachable(a, a.shore, a.goal)).toBe(true)
      // enough spots for its species, notes and puzzles
      expect(a.water.length).toBeGreaterThanOrEqual(6)
      expect(a.land.length).toBeGreaterThanOrEqual(30)
      // the edge is open sea
      for (let x = 0; x < a.w; x++) expect(a.top[x]).toBe(Top.Water)
    })

  it('differs by seed', () => {
    expect(Array.from(layout('cape', 1, 44, 44).top)).not.toEqual(Array.from(layout('cape', 2, 44, 44).top))
  })

  it('spreads spots apart', () => {
    const pts = [
      { x: 0, z: 0 },
      { x: 1, z: 0 },
      { x: 5, z: 0 },
      { x: 9, z: 9 },
    ]
    expect(spread(pts, 3, 3)).toEqual([pts[0], pts[2], pts[3]])
    expect(spread(pts, 3, 3, [{ x: 9, z: 8 }])).toEqual([pts[0], pts[2]])
  })
})

describe('spots by kind', () => {
  it('finds water edges and the covered passage', () => {
    const caves = layout('caves', 3131, 44, 44)
    expect(landBy(caves, 'cover').length).toBeGreaterThanOrEqual(4)
    for (const shape of SHAPES) expect(landBy(layout(shape, 7, 44, 44), 'water').length).toBeGreaterThanOrEqual(4)
  })
})

describe("an islet's trees", () => {
  // the islets as shipped: the shape and seed of each, and how many trees it is to have
  type Place = { shape: Shape; seed: number; trees: Array<{ count: number }> }
  const ISLETS = repoJson5<{ entries: Place[] }>('content/expeditions/expeditions.places.json5').entries.map((p): [Shape, number, number] => [
    p.shape,
    p.seed,
    p.trees.reduce((n, t) => n + t.count, 0),
  ])
  it('every shape has an islet, and each islet is of a shape there is', () => {
    expect([...new Set(ISLETS.map(([shape]) => shape))].sort()).toEqual([...SHAPES].sort())
  })
  for (const [shape, seed, n] of ISLETS)
    it(`${shape} (seed ${seed}): all stand on open ground, the same every visit, out of everyone's way`, () => {
      const l = layout(shape, seed, 44, 44)
      const taken: Pt[] = [l.shore, l.goal, l.dock]
      const things = spreadAll(landBy(l, 'any'), l.land, 12, 3, taken)
      taken.push(...things)
      const keep = [l.goal, ...things]
      const sites = treeSites(l, n, 3, taken, keep)
      expect(sites).toHaveLength(n)
      expect(treeSites(layout(shape, seed, 44, 44), n, 3, taken, keep)).toEqual(sites)
      for (const p of sites) {
        const i = p.x + p.z * l.w
        expect([Top.Grass, Top.Sand]).toContain(l.top[i])
        expect(l.roof[i]).toBe(0)
        for (const q of taken) expect(Math.abs(p.x - q.x) + Math.abs(p.z - q.z)).toBeGreaterThanOrEqual(3)
      }
      for (const p of keep) expect(reachable(l, l.shore, p, sites)).toBe(reachable(l, l.shore, p))
    })

  it('never closes the only way', () => {
    // a strip of land one cell wide: a tree anywhere on it would cut the goal off
    const w = 9
    const strip = { w, d: 3, top: new Uint8Array(w * 3), height: new Uint8Array(w * 3), roof: new Uint8Array(w * 3), water: [], dock: { x: 0, z: 0 } }
    const land: Pt[] = []
    for (let x = 0; x < w; x++) {
      strip.top[x + w] = Top.Grass
      land.push({ x, z: 1 })
    }
    const l = { ...strip, land, shore: { x: 0, z: 1 }, goal: { x: 6, z: 1 } }
    expect(treeSites(l, 3, 1, [l.shore, l.goal], [l.goal])).toEqual([
      { x: 7, z: 1 },
      { x: 8, z: 1 },
    ])
  })
})

describe('expedition progress', () => {
  it('takes a save from before the islets had trees: they grow on the next visit', () => {
    const p = loadProgress({ notes: ['n'], done: {}, solved: [], goals: [], visits: { 'expeditions:cape': 2 } })
    expect(p).toMatchObject({ notes: ['n'], visits: { 'expeditions:cape': 2 }, grown: [], fruits: [] })
    expect(loadProgress({ ...p, grown: ['expeditions:cape', 3], fruits: 'x' })).toMatchObject({ grown: ['expeditions:cape'], fruits: [] })
  })

  it('solves an all-puzzle once every thing is put right, once', () => {
    const p = freshProgress()
    expect(putRight(p, 'a', 0, 2)).toBe(false)
    expect(putRight(p, 'a', 0, 2)).toBe(false)
    expect(putRight(p, 'a', 1, 2)).toBe(true)
    expect(putRight(p, 'a', 1, 2)).toBe(false)
    expect(p.solved).toEqual(['a'])
  })

  it('starts an order-puzzle over after a wrong touch', () => {
    let s = touch(0, 0, 3)
    expect(s).toEqual({ step: 1, wrong: false, solved: false })
    s = touch(s.step, 2, 3)
    expect(s).toEqual({ step: 0, wrong: true, solved: false })
    s = touch(touch(touch(0, 0, 3).step, 1, 3).step, 2, 3)
    expect(s.solved).toBe(true)
  })

  it('opens the goal when all puzzles are solved', () => {
    const p = freshProgress()
    p.solved = ['a']
    expect(goalOpen(p, ['a', 'b'])).toBe(false)
    p.solved.push('b')
    expect(goalOpen(p, ['a', 'b'])).toBe(true)
  })

  it('loads broken saves safely', () => {
    expect(loadProgress(null)).toEqual(freshProgress())
    const p = loadProgress({ notes: ['n', 3], done: { a: [0, -1, 'x', 2], b: 'no' }, visits: { c: 2, d: -1 }, solved: 'bad' })
    expect(p.notes).toEqual(['n'])
    expect(p.done).toEqual({ a: [0, 2] })
    expect(p.visits).toEqual({ c: 2 })
    expect(p.solved).toEqual([])
  })
})

describe('puzzle spots', () => {
  it('always gives a puzzle all of its things', () => {
    const narrow = [
      { x: 0, z: 0 },
      { x: 1, z: 0 },
      { x: 2, z: 0 },
    ]
    const rest = [{ x: 9, z: 9 }]
    expect(spreadAll(narrow, rest, 4, 3, [])).toHaveLength(4)
  })
})

describe('boarding the boat', () => {
  const pockets = (n: number) => (item: string) => (item === 'expeditions:ticket' ? n : 0)
  it('the islets of the route are free', () => {
    expect(boarding({}, pockets(0))).toBe('free')
  })
  it('a far islet takes a ticket, and there is no going without one', () => {
    expect(boarding({ ticket: 'expeditions:ticket' }, pockets(2))).toBe('ticket')
    expect(boarding({ ticket: 'expeditions:ticket' }, pockets(0))).toBe('none')
  })
  it('nobody sails twice at once: no second ticket goes while the boat is under way', () => {
    expect(boarding({ ticket: 'expeditions:ticket' }, pockets(2), true)).toBe('busy')
    expect(boarding({}, pockets(0), true)).toBe('busy')
  })
})
