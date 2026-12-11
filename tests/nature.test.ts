import { describe, expect, it } from 'vitest'
import { chop, cut, liveDay, newTree, shake } from '../src/plugins/nature/growth'
import { cellRandom, lookAt, pickWeighted } from '../src/plugins/nature/looks'

describe('tree growth', () => {
  it('grows sapling → young → grown every 2 days, then bears fruit after 3 more', () => {
    const t = newTree('apple', 100, 0, true)
    const stages: number[] = []
    for (let d = 101; d <= 108; d++) {
      liveDay(t, d, true)
      stages.push(t.stage * 10 + t.fruit)
    }
    expect(stages).toEqual([0, 10, 10, 20, 20, 20, 23, 23])
  })

  it('shaking drops all fruit and they grow back in 3 days; oaks never fruit', () => {
    const t = newTree('apple', 10, 2, true)
    expect(t.fruit).toBe(3)
    expect(shake(t, 10)).toBe(3)
    expect(shake(t, 10)).toBe(0)
    for (let d = 11; d <= 12; d++) liveDay(t, d, true)
    expect(t.fruit).toBe(0)
    liveDay(t, 13, true)
    expect(t.fruit).toBe(3)
    const oak = newTree('oak', 10, 2, false)
    for (let d = 11; d <= 20; d++) liveDay(oak, d, false)
    expect(oak.fruit).toBe(0)
  })

  it('gives 3 wood a day', () => {
    const t = newTree('oak', 1, 2, false)
    expect([chop(t, 1), chop(t, 1), chop(t, 1), chop(t, 1)]).toEqual([true, true, true, false])
    expect(chop(t, 2)).toBe(true)
    // going back to a date already lived doesn't grow the wood back (stage 29)
    expect([chop(t, 2), chop(t, 2)]).toEqual([true, true])
    expect(chop(t, 2)).toBe(false)
    expect(chop(t, 1)).toBe(false)
    liveDay(t, 1, false)
    expect(chop(t, 1)).toBe(false)
    expect(chop(newTree('oak', 1, 0, false), 1)).toBe(false)
  })

  it('falls at the third blow of a day; a new day starts the count over, its wood does not matter', () => {
    const t = newTree('oak', 1, 2, false)
    for (let i = 0; i < 4; i++) chop(t, 1) // all its wood is taken
    expect([cut(t, 1, 3), cut(t, 1, 3)]).toEqual([false, false])
    expect([cut(t, 2, 3), cut(t, 2, 3), cut(t, 2, 3)]).toEqual([false, false, true])
    expect(cut(newTree('oak', 1, 1, false), 1, 1)).toBe(false)
  })
})

describe('kinds of trees', () => {
  it('a tree looks the same in the same cell, and they differ', () => {
    const looks = ['a', 'b', 'c']
    const seen = new Set<string>()
    for (let x = 0; x < 20; x++) {
      for (let z = 0; z < 20; z++) {
        const l = lookAt(looks, x, z)!
        expect(lookAt(looks, x, z)).toBe(l)
        seen.add(l)
      }
    }
    expect(seen.size).toBe(3)
    expect(lookAt([], 1, 1)).toBeUndefined()
  })
  it('grow wild by their weights', () => {
    const kinds = [
      { id: 'oak', weight: 3 },
      { id: 'none', weight: 0 },
      { id: 'birch', weight: 1 },
    ]
    let oaks = 0
    for (let i = 0; i < 1000; i++) {
      const k = pickWeighted(kinds, cellRandom(i, i * 7))!
      expect(k.id).not.toBe('none')
      if (k.id === 'oak') oaks++
    }
    expect(oaks).toBeGreaterThan(680)
    expect(oaks).toBeLessThan(820)
    expect(pickWeighted([], 0.5)).toBeUndefined()
  })
})

import { breedColor } from '../src/plugins/garden/genetics'

describe('flower genetics', () => {
  const rules = [
    { a: 'red', b: 'white', child: 'pink', chance: 0.5 },
    { a: 'white', b: 'white', child: 'purple', chance: 0.25 },
  ]
  it('gives the special color by its chance, otherwise a parent color (order of parents ignored)', () => {
    let s = 1
    const rand = () => (s = (s * 16807) % 2147483647) / 2147483647
    const kids = Array.from({ length: 1000 }, () => breedColor(rules, 'white', 'red', rand))
    const pink = kids.filter((k) => k === 'pink').length
    expect(pink).toBeGreaterThan(400)
    expect(pink).toBeLessThan(600)
    expect(kids.every((k) => ['pink', 'red', 'white'].includes(k))).toBe(true)
    const yellow = Array.from({ length: 50 }, () => breedColor(rules, 'yellow', 'yellow', rand))
    expect(new Set(yellow)).toEqual(new Set(['yellow']))
  })
})
