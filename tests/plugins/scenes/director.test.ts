/** Whose turn it is to be told: news gathers while the player is busy, and each teller comes once. */
import { describe, expect, it } from 'vitest'
import { Director, type Told } from '../../../src/plugins/scenes/director'

const told = (key: string, topic: string, teller = 'kapa', more: Partial<Told> = {}): Told => ({ key, topic, teller, order: 0, woven: true, ...more })
const director = () => new Director<Told>({ gatherFor: 1, between: 3, topics: ['story', 'projects', 'morning'] })
const keys = (group: Told[] | null) => group?.map((n) => n.key) ?? null

describe('news', () => {
  it('waits until the player has been free for a little, without a break', () => {
    const d = director()
    d.tick(10, true)
    d.tell(told('a', 'projects'))
    expect(d.tick(0.6, true)).toBeNull()
    expect(d.tick(0.6, false)).toBeNull()
    expect(d.tick(0.6, true)).toBeNull()
    d.tell(told('b', 'projects'))
    expect(keys(d.tick(0.6, true))).toEqual(['a', 'b'])
    expect(d.tick(10, true)).toBeNull()
  })

  it('of one teller comes together, in the order of its topics; another teller comes after a pause', () => {
    const d = director()
    d.tell(told('day', 'morning'))
    d.tell(told('pier', 'projects', 'kapa', { order: 2 }))
    d.tell(told('note', 'story', 'mira'))
    d.tell(told('trail', 'projects', 'kapa', { order: 1 }))
    d.tell(told('odd', 'nobody knows'))
    expect(keys(d.tick(1, true))).toEqual(['note'])
    d.tick(5, false)
    expect(d.tick(2, true)).toBeNull()
    expect(keys(d.tick(1, true))).toEqual(['trail', 'pier', 'day', 'odd'])
  })

  it('a scene with a question is not mixed with the others: it comes on its own, after them', () => {
    const d = director()
    d.tell(told('ask', 'story', 'kapa', { woven: false }))
    d.tell(told('trail', 'projects'))
    d.tell(told('day', 'morning'))
    expect(keys(d.tick(1, true))).toEqual(['trail', 'day'])
    // …at once, before anyone else: she is here already
    expect(d.hasMore('kapa')).toBe(true)
    d.tell(told('note', 'story', 'mira', { order: -1 }))
    expect(keys(d.tick(1, true))).toEqual(['ask'])
    expect(d.tick(1, true)).toBeNull()
    expect(keys(d.tick(2, true))).toEqual(['note'])
  })

  it('a story is told in its order: what came after its question waits for it', () => {
    const d = director()
    d.tell(told('found', 'story'))
    d.tell(told('ask', 'story', 'kapa', { woven: false }))
    d.tell(told('answer', 'story'))
    d.tell(told('trail', 'projects'))
    expect(keys(d.tick(1, true))).toEqual(['found', 'trail'])
    expect(keys(d.tick(1, true))).toEqual(['ask'])
    expect(keys(d.tick(1, true))).toEqual(['answer'])
  })

  it('told again before its turn takes the place of the first', () => {
    const d = director()
    const first = told('trail', 'projects')
    const again = told('trail', 'projects')
    expect(d.tell(first)).toBeUndefined()
    expect(d.tell(again)).toBe(first)
    expect(d.tick(1, true)).toEqual([again])
  })
})
