import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { chooseSpots, growToday } from '../../../src/plugins/weeds/spots'

const base = { seed: 7, day: 3, sizeX: 64, sizeZ: 64, want: 8, margin: 3, tries: 500, ok: () => true }

describe('weeds', () => {
  it('come up in the same cells on the same island and day, elsewhere the next day', () => {
    const a = chooseSpots(base)
    expect(a).toEqual(chooseSpots(base))
    expect(a).toHaveLength(8)
    expect(chooseSpots({ ...base, day: 4 })).not.toEqual(a)
    expect(new Set(a.map((c) => `${c.x},${c.z}`)).size).toBe(8)
  })

  it('only where they can grow, and not at the very edge', () => {
    const ok = (x: number, z: number) => (x + z) % 5 === 0 // e.g. lawn here and there
    const cells = chooseSpots({ ...base, want: 30, ok })
    expect(cells.length).toBe(30)
    for (const c of cells) {
      expect(ok(c.x, c.z)).toBe(true)
      expect(c.x).toBeGreaterThanOrEqual(3)
      expect(c.x).toBeLessThan(61)
    }
    // nowhere to grow: none, and the search gives up
    expect(chooseSpots({ ...base, ok: () => false })).toEqual([])
  })

  it('a few each morning, up to the limit', () => {
    expect(growToday(0, 6, 40)).toBe(6)
    expect(growToday(37, 6, 40)).toBe(3)
    expect(growToday(45, 6, 40)).toBe(0)
  })
})

describe('weeds and things lying in them', () => {
  const priority = (file: string, id: string) => Number(new RegExp(`id: '${id}',[^}]*?priority: (-?\\d+)`).exec(readFileSync(file, 'utf8'))?.[1])
  it('the weed is pulled first, then what lies there is picked up', () => {
    const pickup = priority('src/plugins/items/index.tsx', 'items:pickup')
    expect(pickup).toBeGreaterThan(0)
    expect(priority('src/plugins/weeds/index.ts', 'weeds:pull')).toBeGreaterThan(pickup)
  })
})
