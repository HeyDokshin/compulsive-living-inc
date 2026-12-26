/** Rooms are worlds of their own, far off the island: where each lies, how big it is, and how a save keeps them. */
import { describe, expect, it } from 'vitest'
import { fromCorner, Interiors, legacyCorners, originOf, ROOM_STRIDE, roomChunks, ROOMS_FROM } from '../../../src/engine/world/Interiors'

/** Chunks across the world of a 40 × 40 hall: 40 cells and a margin of 8 either side are 56, four chunks of 16. */
const HALL_CHUNKS = 4

describe('Interiors', () => {
  it('puts each room in a world of its own, far off the island, and finds rooms by point', () => {
    const i = new Interiors()
    const a = i.area('a:one')
    const b = i.area('a:two')
    expect(a.x).toBeGreaterThanOrEqual(ROOMS_FROM)
    expect(b.x).toBeGreaterThan(a.x + a.w) // side by side, never overlapping
    expect(i.area('a:one')).toEqual(a)
    expect(i.roomAt(b.x + 1, b.z + 1)).toBe('a:two')
    expect(i.roomAt(a.x + 1, a.z + 1)).toBe('a:one')
    expect(i.roomAt(120, 3)).toBeNull() // the island
    const j = new Interiors()
    j.load(i.save())
    expect(j.area('a:two')).toEqual(b)
    expect(originOf(0).x).toBe(ROOMS_FROM)
  })

  it('moves old corner rooms into their own worlds', () => {
    const corners = legacyCorners({ current: null, slots: { 'a:house': 1 } }, 8, 8)
    expect(corners).toEqual([{ id: 'a:house', box: { x: 112, z: 0, w: 16, d: 16 } }])
    const area = new Interiors().area('a:house')
    expect(fromCorner(corners[0]!.box, area, 112 + 5.5, 7.5)).toEqual({ x: area.x + 5.5, z: area.z + 7.5 })
  })

  it('keeps the rooms where plugins found them when a save comes in', () => {
    const i = new Interiors()
    const house = i.area('a:house') // plugins ask while loading…
    i.load({ current: null }) // …an old save without room numbers changes nothing
    expect(i.area('a:house')).toEqual(house)
    i.load({ current: null, rooms: { 'a:museum': 0 } }) // a save that put another room there
    expect(i.area('a:museum').x).toBe(house.x)
    expect(i.area('a:house').x).not.toBe(house.x)
  })

  it('sizes a room world to its room, never past its place and never moving old rooms', () => {
    const i = new Interiors()
    const small = i.area('a:small')
    i.setSize('a:hall', 30, 22)
    const hall = i.area('a:hall')
    expect([hall.w, hall.d]).toEqual([30, 22])
    expect(i.chunks('a:hall')).toBe(3)
    expect(i.chunks('a:small')).toBe(2)
    expect(hall.x - small.x).toBe(ROOM_STRIDE) // the usual stride: saved furniture stays where it was
    expect(hall.x + hall.w).toBeLessThanOrEqual(originOf(1).x + ROOM_STRIDE)
    expect(i.roomAt(hall.x + 28, hall.z + 20)).toBe('a:hall')
    i.setSize('a:huge', 200, 200)
    expect(i.area('a:huge').w).toBe(48)
    expect(roomChunks(48, 10)).toBe(4)
  })

  it('keeps the way back to the island when going from room to room', () => {
    const i = new Interiors()
    i.enter('a:one', { x: 1, y: 2, z: 3, rotY: 0 })
    i.enter('a:two', { x: 9, y: 9, z: 9, rotY: 0 })
    expect(i.exit()).toEqual({ x: 1, y: 2, z: 3, rotY: 0 })
  })

  /** Two usual rooms and a hall larger than usual, as plugins ask for them. */
  function threeRooms() {
    const interiors = new Interiors()
    interiors.setSize('hall', 40, 40)
    return { interiors, a: interiors.origin('a'), b: interiors.origin('b'), hall: interiors.origin('hall') }
  }

  it('numbers rooms as they are asked for, and gives a larger room more chunks', () => {
    const { interiors, a, b, hall } = threeRooms()
    expect(a).toEqual(originOf(0))
    expect(b).toEqual(originOf(1))
    expect(hall).toEqual(originOf(2))
    expect(interiors.chunks('hall')).toBe(HALL_CHUNKS)
  })

  it('finds no room where either coordinate is short of the rooms, or past the last room', () => {
    const { interiors, a } = threeRooms()
    expect(interiors.roomAt(0, 0)).toBeNull()
    expect(interiors.roomAt(a.x + 2, 10)).toBeNull()
    expect(interiors.roomAt(10, a.z + 2)).toBeNull()
    expect(interiors.roomAt(ROOMS_FROM + 99 * ROOM_STRIDE + 1, ROOMS_FROM + 1)).toBeNull()
  })

  it('finds each room up to the edge of its world, and nothing just past it', () => {
    const { interiors, b } = threeRooms()
    const aBounds = interiors.bounds('a')
    const hallBounds = interiors.bounds('hall')
    expect(interiors.roomAt(aBounds.x, aBounds.z)).toBe('a')
    expect(interiors.roomAt(aBounds.x + aBounds.w - 1, aBounds.z + aBounds.d - 1)).toBe('a')
    expect(interiors.roomAt(aBounds.x + aBounds.w, aBounds.z)).toBeNull()
    expect(interiors.roomAt(aBounds.x, aBounds.z + aBounds.d)).toBeNull()
    expect(interiors.roomAt(b.x + 5, b.z + 5)).toBe('b')
    expect(interiors.roomAt(hallBounds.x + hallBounds.w - 1, hallBounds.z + hallBounds.d - 1)).toBe('hall')
  })

  it('keeps room numbers through a save, a reset and a load; a room asked for in between moves to a free number', () => {
    const { interiors, a, b, hall } = threeRooms()
    const hallBounds = interiors.bounds('hall')
    const saved = interiors.save()
    interiors.reset()
    expect(interiors.roomAt(a.x + 2, a.z + 2)).toBeNull()

    expect(interiors.origin('latecomer')).toEqual(originOf(0))
    interiors.load(saved)
    expect(interiors.roomAt(a.x + 2, a.z + 2)).toBe('a')
    expect(interiors.roomAt(b.x + 2, b.z + 2)).toBe('b')
    expect(interiors.roomAt(hall.x + hallBounds.w - 1, hall.z + hallBounds.d - 1)).toBe('hall')
    expect(interiors.origin('latecomer')).toEqual(originOf(3))
    expect(interiors.roomAt(originOf(3).x + 2, originOf(3).z + 2)).toBe('latecomer')
  })
})

it('one who was brought in comes out where they are told to, also from another room', () => {
  const i = new Interiors()
  const at = (x: number) => ({ x, y: 0, z: 0, rotY: 0 })
  i.enter('a:cave', at(1))
  i.enter('a:home', at(2), at(9))
  expect(i.back?.x).toBe(9)
  i.enter('a:cave', at(3))
  expect(i.back?.x).toBe(9)
})
