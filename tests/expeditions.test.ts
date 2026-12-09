import { describe, expect, it } from 'vitest'
import { landBy, layout, reachable, spread, spreadAll, Top, type Shape } from '../src/plugins/expeditions/gen'
import { freshProgress, goalOpen, loadProgress, putRight, touch } from '../src/plugins/expeditions/progress'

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

describe('expedition progress', () => {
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
