import { describe, expect, it } from 'vitest'
import {
  activeStep,
  begin,
  bump,
  complete,
  freshArc,
  loadArc,
  missed,
  openActivities,
  partDone,
  stepOrder,
  tracked,
  type StepDef,
} from '../../../src/plugins/festivals/arc'

const steps: StepDef[] = [
  { id: 'c1', arc: 'f', part: 'after', order: 1, track: 'morning', count: 1 },
  { id: 'x1', arc: 'f', part: 'evening', order: 5, track: 'catch', count: 2, optional: true, memory: { track: 'visit', count: 1 } },
  { id: 'b1', arc: 'f', part: 'evening', order: 1, track: 'guest', count: 1 },
  { id: 'a2', arc: 'f', part: 'prep', order: 2, track: 'talk', count: 2 },
  { id: 'a1', arc: 'f', part: 'prep', order: 1, track: 'deliver', params: { tag: '#core:wood' }, count: 3 },
  { id: 'z', arc: 'other', part: 'prep', order: 1, track: 'craft', count: 1 },
]
const order = stepOrder(steps, 'f')
const step = (id: string) => order.find((s) => s.id === id)!
/** A live arc with these steps done. */
const at = (...done: string[]) => {
  const s = freshArc()
  begin(s, 2026, 'live')
  for (const id of done) complete(s, step(id))
  return s
}

describe('festival arc', () => {
  it('goes part by part, step by step', () => {
    expect(order.map((s) => s.id)).toEqual(['a1', 'a2', 'b1', 'x1', 'c1'])
    const s = freshArc()
    expect(activeStep(order, s)).toBeNull() // not begun
    expect(bump(order, s, 'deliver', 3)).toBeNull()
    begin(s, 2026, 'live')
    expect(activeStep(order, s)?.id).toBe('a1')
    expect(bump(order, s, 'talk', 1)).toBeNull() // a2 is later
    expect(s.progress).toEqual({})
    expect(bump(order, s, 'deliver', 2, (p) => p.tag === '#core:stone')).toBeNull()
    expect(bump(order, s, 'deliver', 2, (p) => p.tag === '#core:wood')).toBeNull()
    expect(s.progress.a1).toBe(2)
    const done = bump(order, s, 'deliver', 5)
    expect(done?.id).toBe('a1')
    complete(s, done!)
    expect(s.progress).toEqual({})
    expect(activeStep(order, s)?.id).toBe('a2')
    for (const id of ['a2', 'b1', 'c1']) complete(s, step(id))
    expect(activeStep(order, s)).toBeNull()
  })

  it('activities of the evening are open beside its steps and are not needed', () => {
    const s = at('a1')
    expect(openActivities(order, s)).toEqual([]) // the evening has not come
    expect(bump(order, s, 'catch', 1)).toBeNull()
    expect(s.progress.x1).toBeUndefined()
    complete(s, step('a2'))
    expect(openActivities(order, s).map((a) => a.id)).toEqual(['x1'])
    expect(bump(order, s, 'catch', 1)).toBeNull()
    expect(s.progress.x1).toBe(1)
    // …unless the plugin says the evening has not come
    expect(bump(order, s, 'catch', 1, undefined, (x) => x.part !== 'evening')).toBeNull()
    expect(bump(order, s, 'guest', 1, undefined, (x) => x.part !== 'evening')).toBeNull()
    expect(s.progress).toEqual({ x1: 1 })
    expect(partDone(order, 'evening', s.done)).toBe(false)
    complete(s, step('b1'))
    expect(partDone(order, 'evening', s.done)).toBe(true) // without x1
    // the evening goes on until the morning after
    expect(activeStep(order, s)?.id).toBe('c1')
    expect(bump(order, s, 'catch', 1)?.id).toBe('x1')
    complete(s, step('x1'))
    expect(openActivities(order, s)).toEqual([])
  })

  it('an activity left undone closes when the story moves on', () => {
    const s = at('a1', 'a2', 'b1', 'c1')
    expect(openActivities(order, s)).toEqual([])
    expect(bump(order, s, 'catch', 5)).toBeNull()
  })

  it('finishing an activity does not forget the neighbours already asked', () => {
    const s = at('a1')
    s.talked.push('n1')
    complete(s, step('x1'))
    expect(s.talked).toEqual(['n1'])
    complete(s, step('a2'))
    expect(s.talked).toEqual([])
  })

  it('begins once a year', () => {
    const s = at('a1')
    s.progress.a2 = 1
    begin(s, 2026, 'live')
    expect(s.done).toEqual(['a1'])
    expect(s.progress).toEqual({ a2: 1 })
    s.finished.push(2025)
    s.owed.push('2026:prep')
    begin(s, 2027, 'live')
    expect(s).toMatchObject({ year: 2027, mode: 'live', done: [], progress: {}, talked: [], finished: [2025], owed: ['2026:prep'] })
  })

  it('a finished year does not begin again', () => {
    const s = at('a1', 'a2', 'b1', 'c1')
    s.finished.push(2026)
    begin(s, 2027, 'live')
    complete(s, step('a1'))
    begin(s, 2026, 'live') // the date was set back
    expect(s).toMatchObject({ year: 2027, done: ['a1'] })
    begin(s, 2026, 'memory')
    expect(s.year).toBe(2027)
  })

  it('a missed festival is played from memory, from the start, with its own steps', () => {
    const s = at('a1', 'a2')
    expect(missed(order, s, 2026)).toBe(true)
    expect(missed(order, freshArc(), 2026)).toBe(true)
    expect(tracked(step('x1'), s)).toEqual({ track: 'catch', params: {}, count: 2 })
    begin(s, 2026, 'memory')
    expect(s).toMatchObject({ year: 2026, mode: 'memory', done: [] })
    expect(tracked(step('x1'), s)).toEqual({ track: 'visit', params: {}, count: 1 })
    expect(tracked(step('a1'), s)).toEqual({ track: 'deliver', params: { tag: '#core:wood' }, count: 3 })
    // the window opening again that year does not take it back to live
    begin(s, 2026, 'live')
    expect(s.mode).toBe('memory')
    for (const id of ['a1', 'a2', 'b1']) complete(s, step(id))
    expect(bump(order, s, 'catch', 1)).toBeNull()
    expect(bump(order, s, 'visit', 1)?.id).toBe('x1')
    expect(missed(order, s, 2026)).toBe(true)
    complete(s, step('c1'))
    expect(missed(order, s, 2026)).toBe(false)
    expect(missed(order, s, 2027)).toBe(true)
    s.finished.push(2026)
    begin(s, 2027, 'live')
    expect(missed(order, s, 2026)).toBe(false)
  })

  it('loads old or odd saves', () => {
    expect(loadArc(null)).toEqual(freshArc())
    expect(loadArc(undefined)).toEqual(freshArc())
    const s = loadArc({
      done: ['a1', 'a1', 3 as never],
      mode: 'odd' as never,
      year: '7' as never,
      finished: [2026, 2026, 'x' as never],
      progress: null as never,
    })
    expect(s).toEqual({ ...freshArc(), done: ['a1'], finished: [2026] })
    const kept = loadArc({ year: 2026, mode: 'memory', progress: { a2: 1, bad: 'x' as never }, scenes: ['s', 's'], owed: ['2026:prep'] })
    expect(kept).toMatchObject({ year: 2026, mode: 'memory', progress: { a2: 1 }, scenes: ['s'], owed: ['2026:prep'] })
  })
})
