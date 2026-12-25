import { describe, expect, it } from 'vitest'
import { tossPose, tossTime, type TossPose, type TossRules } from '@shared/toss'

const fall: TossRules = { seconds: 0.5, arc: 0, bounce: 0.09, squash: 0.25 }
const thrown: TossRules = { seconds: 0.45, arc: 0.5, bounce: 0.2, squash: 0.25 }
const from = { x: 0.8, y: 1.6, z: -0.4, roll: 2 }
const at = (age: number, r = fall, f = from) => {
  const out: TossPose = { x: 9, y: 9, z: 9, roll: 9, tall: 9, size: 9 }
  return { moving: tossPose(age, f, r, out), ...out }
}

describe.each([
  ['falling out of a tree', fall],
  ['thrown down', thrown],
])('%s', (_name, r) => {
  it('is held until its turn', () => {
    expect(at(-0.3, r)).toEqual({ moving: true, ...from, tall: 1, size: 1 })
  })

  it('ends exactly where it lies, as it is, and stays there', () => {
    for (const age of [tossTime(from.y, r) + 1e-6, 5]) expect(at(age, r)).toEqual({ moving: false, x: 0, y: 0, z: 0, roll: 0, tall: 1, size: 1 })
  })

  it('never goes under the ground, hops lower each time and is squashed as it lands', () => {
    const after: number[] = []
    for (let age = 0; age < tossTime(from.y, r); age += 0.002) {
      expect(at(age, r).y).toBeGreaterThanOrEqual(0)
      if (age > r.seconds) after.push(at(age, r).y)
    }
    expect(Math.max(...after)).toBeGreaterThan(0.05)
    expect(Math.max(...after)).toBeLessThan(from.y * 0.5)
    expect(at(r.seconds + 0.001, r).tall).toBeLessThan(0.8)
    expect(at(r.seconds - 0.001, r).tall).toBeGreaterThan(1)
  })

  it('does not jump from one frame to the next', () => {
    let last = at(0, r)
    for (let age = 0; age < 1.5; age += 1 / 120) {
      const p = at(age, r)
      expect(Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z)).toBeLessThan(0.09)
      last = p
    }
  })
})

it('gathers speed as it falls, and rises first when it is thrown', () => {
  expect(at(0.1).y - at(0.2).y).toBeLessThan(at(0.3).y - at(0.4).y)
  expect(at(0.05, thrown).y).toBeGreaterThan(from.y)
})

it('comes up out of a hole without a dip, and lies still at once without a hop or a squash', () => {
  expect(at(0.2, thrown, { ...from, y: -0.5 }).y).toBeGreaterThan(-0.5)
  expect(at(0.5, { seconds: 0.5, arc: 0, bounce: 0, squash: 0 }).moving).toBe(false)
})

it('grows from the size it hung with to its own on the way down', () => {
  const hung = { ...fall, size: 0.7 }
  expect(at(-1, hung).size).toBeCloseTo(0.7)
  expect(at(0.25, hung).size).toBeCloseTo(0.85)
  expect(at(0.6, hung).size).toBe(1)
})
