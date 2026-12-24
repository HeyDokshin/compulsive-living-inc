import { describe, expect, it } from 'vitest'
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
