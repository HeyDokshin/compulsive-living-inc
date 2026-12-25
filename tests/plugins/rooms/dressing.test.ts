/** What dresses a room: where a thing on a wall stands, what goes with a level, and the lamplight painted under it. */
import { describe, expect, it } from 'vitest'
import { dressingAt, dressingPlace } from '../../../src/plugins/rooms/dressing'
import { eveningAt, layPools } from '../../../src/plugins/rooms/pools'

describe('dressing', () => {
  it('stands on its wall, turned to the room', () => {
    const room = { w: 12, d: 10 }
    expect(dressingPlace(room, 'north', [3, 2, 0.1])).toMatchObject({ x: 3, y: 2, z: 1.1, rotY: 0 })
    expect(dressingPlace(room, 'south', [3, 2, 0.1])).toMatchObject({ x: 3, z: 8.9, rotY: Math.PI })
    expect(dressingPlace(room, 'west', [3, 2, 0.1])).toMatchObject({ x: 1.1, z: 3, rotY: Math.PI / 2 })
    expect(dressingPlace(room, 'east', [3, 2, 0.1, 90, 2])).toMatchObject({ x: 10.9, z: 3, rotY: 0, scale: 2 })
    expect(dressingPlace(room, undefined, [3, 0, 4])).toMatchObject({ x: 3, z: 4, rotY: 0, scale: 1 })
  })

  it('is of the set asked for, up to its level', () => {
    const defs = [
      { id: 'a', set: 'one', level: 1 },
      { id: 'b', set: 'one', level: 3 },
      { id: 'c', set: 'two', level: 1 },
    ]
    expect(dressingAt(defs, 'one', 2).map((d) => d.id)).toEqual(['a'])
    expect(dressingAt(defs, 'one', 3).map((d) => d.id)).toEqual(['a', 'b'])
    expect(dressingAt(defs, ['one', 'two'], 1).map((d) => d.id)).toEqual(['a', 'c'])
  })
})

describe('lamplight painted in a room', () => {
  it('is cut to the floor and the tops it falls on', () => {
    const m = layPools(
      [[6, 6, 3, 0.5]],
      [
        [1, 1, 12 - 1, 10 - 1, 0],
        [1, 1, 11, 2, 1],
        [4, 5, 8, 7, 0.9],
      ],
    )
    expect(m.index.length / 6).toBe(2)
    for (let i = 0; i < m.position.length; i += 3) {
      expect(m.position[i]).toBeGreaterThanOrEqual(1)
      expect(m.position[i]).toBeLessThanOrEqual(12 - 1)
      expect(m.position[i + 2]).toBeLessThanOrEqual(10 - 1)
    }
    for (const v of m.uv) {
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThanOrEqual(1)
    }
    expect(layPools([[-9, -9, 1, 1]], [[1, 1, 11, 9, 0]]).index).toEqual([])
  })

  it('comes on in the evening and is gone by day', () => {
    expect(eveningAt(15.5, 17.5, 20)).toBe(0)
    expect(eveningAt(11, 17.5, 20)).toBe(0)
    expect(eveningAt(21.5, 17.5, 20)).toBe(1)
    expect(eveningAt(2, 17.5, 20)).toBe(1)
  })
})
