import { describe, expect, it } from 'vitest'
import { DEFAULT_RULES, chop, cut, liveDay, newTree, shake, stickDue } from '../../../src/plugins/nature/growth'
import { cellRandom, dayRandom, firstFruit, lookAt, pickWeighted, stickFalls } from '../../../src/plugins/nature/looks'

describe('tree growth', () => {
  it('grows sapling → young → grown every 2 days, then bears one fruit a day up to three', () => {
    const t = newTree('apple', 100, 0)
    const stages: number[] = []
    for (let d = 101; d <= 109; d++) {
      liveDay(t, d, true)
      stages.push(t.stage * 10 + t.fruit)
    }
    expect(stages).toEqual([0, 10, 10, 20, 21, 22, 23, 23, 23])
  })

  it('shaking drops all fruit, they grow back one a day and stop at three; oaks never fruit', () => {
    const t = newTree('apple', 10, 2, 3)
    expect(shake(t, 10)).toBe(3)
    expect(shake(t, 10)).toBe(0)
    const counts: number[] = []
    for (let d = 10; d <= 15; d++) {
      liveDay(t, d, true)
      counts.push(t.fruit)
    }
    expect(counts).toEqual([0, 1, 2, 3, 3, 3])
    const oak = newTree('oak', 10, 2)
    for (let d = 11; d <= 20; d++) liveDay(oak, d, false)
    expect(oak.fruit).toBe(0)
  })

  it('a tree that was full does not refill at once: days spent full do not count', () => {
    const t = newTree('apple', 10, 2, 3)
    for (let d = 11; d <= 40; d++) liveDay(t, d, true)
    expect(shake(t, 40)).toBe(3)
    liveDay(t, 40, true)
    expect(t.fruit).toBe(0)
    liveDay(t, 41, true)
    expect(t.fruit).toBe(1)
  })

  it('the same day again (a reload, a repeated event) grows nothing more', () => {
    const t = newTree('apple', 10, 2, 0)
    for (let i = 0; i < 5; i++) liveDay(t, 11, true)
    expect(t.fruit).toBe(1)
    const again = JSON.parse(JSON.stringify(t)) as typeof t
    expect(liveDay(again, 11, true)).toBe(false)
    expect(again).toEqual(t)
  })

  it('skipped days give as much as lived ones, whether or not each was told of', () => {
    for (const days of [1, 2, 3, 40]) {
      const lived = newTree('apple', 10, 2, 0)
      for (let d = 11; d <= 10 + days; d++) liveDay(lived, d, true)
      const jumped = newTree('apple', 10, 2, 0)
      liveDay(jumped, 10 + days, true)
      expect(jumped.fruit).toBe(Math.min(3, days))
      expect(lived.fruit).toBe(jumped.fruit)
    }
  })

  it('going back in time and forth again pays nothing twice', () => {
    const t = newTree('apple', 10, 2, 0)
    liveDay(t, 12, true)
    expect(shake(t, 12)).toBe(2)
    for (const d of [10, 11, 12]) {
      liveDay(t, d, true)
      expect(shake(t, d)).toBe(0)
    }
    liveDay(t, 13, true)
    expect(t.fruit).toBe(1)
  })

  it('a slower kind of growth: a fruit every so many days', () => {
    const rules = { ...DEFAULT_RULES, fruitDays: 2 }
    const t = newTree('apple', 10, 2, 0, rules)
    const counts: number[] = []
    for (let d = 11; d <= 16; d++) {
      liveDay(t, d, true, rules)
      counts.push(t.fruit)
    }
    expect(counts).toEqual([0, 1, 1, 2, 2, 3])
  })

  it('trees from older saves: an empty one bears on the day it was promised, a full one stays full', () => {
    const old = { kind: 'apple', stage: 2, fruit: 0, fruitDay: 13, growDay: 2, wood: 0, woodDay: 10 }
    const counts: number[] = []
    for (let d = 11; d <= 16; d++) {
      liveDay(old, d, true)
      counts.push(old.fruit)
    }
    expect(counts).toEqual([0, 0, 1, 2, 3, 3])
    const full = { ...old, fruit: 3, fruitDay: 4 }
    expect(liveDay(full, 20, true)).toBe(false)
    expect(full.fruit).toBe(3)
  })

  it('wild trees start with 0…3 fruit: the same on the same island, all of them met', () => {
    const seen = new Map<number, number>()
    let other = 0
    for (let x = 0; x < 20; x++)
      for (let z = 0; z < 20; z++) {
        const n = firstFruit(7, x, z, 3)
        expect(firstFruit(7, x, z, 3)).toBe(n)
        seen.set(n, (seen.get(n) ?? 0) + 1)
        if (firstFruit(8, x, z, 3) !== n) other++
      }
    expect([...seen.keys()].sort()).toEqual([0, 1, 2, 3])
    for (const n of seen.values()) expect(n).toBeGreaterThan(60)
    expect(other).toBeGreaterThan(200)
  })

  it('gives 3 wood a day', () => {
    const t = newTree('oak', 1, 2)
    expect([chop(t, 1), chop(t, 1), chop(t, 1), chop(t, 1)]).toEqual([true, true, true, false])
    expect(chop(t, 2)).toBe(true)
    // going back to a date already lived doesn't grow the wood back (stage 29)
    expect([chop(t, 2), chop(t, 2)]).toEqual([true, true])
    expect(chop(t, 2)).toBe(false)
    expect(chop(t, 1)).toBe(false)
    liveDay(t, 1, false)
    expect(chop(t, 1)).toBe(false)
    expect(chop(newTree('oak', 1, 0), 1)).toBe(false)
  })

  it('falls at the third blow of a day; a new day starts the count over, its wood does not matter', () => {
    const t = newTree('oak', 1, 2)
    for (let i = 0; i < 4; i++) chop(t, 1) // all its wood is taken
    expect([cut(t, 1, 3), cut(t, 1, 3)]).toEqual([false, false])
    expect([cut(t, 2, 3), cut(t, 2, 3), cut(t, 2, 3)]).toEqual([false, false, true])
    expect(cut(newTree('oak', 1, 1), 1, 1)).toBe(false)
  })
})

describe('sticks', () => {
  it('a tree is shaken for a stick once a day, not again after going back in time, never a young one', () => {
    const t = newTree('oak', 1, 2)
    expect([stickDue(t, 5), stickDue(t, 5), stickDue(t, 4), stickDue(t, 6)]).toEqual([true, false, false, true])
    const loaded = JSON.parse(JSON.stringify(t)) as typeof t
    expect(stickDue(loaded, 6)).toBe(false)
    expect(stickDue(newTree('oak', 1, 1), 5)).toBe(false)
  })

  it('whether one falls is settled by the island, the day and the cell, about as often as asked', () => {
    let n = 0
    let same = 0
    for (let day = 20000; day < 20100; day++)
      for (let x = 0; x < 20; x++) {
        const falls = stickFalls(77, day, x, 3, 0.35)
        expect(stickFalls(77, day, x, 3, 0.35)).toBe(falls)
        if (falls) n++
        if (falls === stickFalls(77, day + 1, x, 3, 0.35)) same++
      }
    expect(n / 2000).toBeGreaterThan(0.3)
    expect(n / 2000).toBeLessThan(0.4)
    expect(same / 2000).toBeLessThan(0.65)
    expect(stickFalls(77, 20000, 1, 1, 0)).toBe(false)
  })

  it("a morning's numbers are the same for the same day", () => {
    const row = (day: number) => Array.from({ length: 8 }, dayRandom(5, day))
    expect(row(20000)).toEqual(row(20000))
    expect(row(20000)).not.toEqual(row(20001))
    expect(row(20000).every((v) => v >= 0 && v < 1)).toBe(true)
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

import { breedColor } from '../../../src/plugins/garden/genetics'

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
