/** A room one is in: a save made inside it opens inside it, and a room is as big as it was asked to be. */
import { describe, expect, it } from 'vitest'
import { Interiors, MAX_ROOM_SIZE } from '../../../src/engine/world/Interiors'

describe('being in a room', () => {
  it('remembers being inside across a save', () => {
    const i = new Interiors()
    i.enter('museum', { x: 1, y: 2, z: 3, rotY: 0 })
    const area = i.area('museum')
    const j = new Interiors()
    j.load(i.save())
    expect(j.current).toBe('museum')
    expect(j.area('museum')).toEqual(area)
    expect(j.exit()).toEqual({ x: 1, y: 2, z: 3, rotY: 0 })
    expect(j.current).toBeNull()
    expect(j.exit()).toBeNull()
  })

  it('gives a room the size asked for, and never more than the biggest there is', () => {
    const i = new Interiors()
    i.setSize('museum', 32, 22)
    expect(i.area('museum')).toMatchObject({ w: 32, d: 22 })
    i.setSize('museum', MAX_ROOM_SIZE + 10, 22)
    expect(i.area('museum').w).toBe(MAX_ROOM_SIZE)
  })
})
