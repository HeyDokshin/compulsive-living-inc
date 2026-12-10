import { readFileSync } from 'node:fs'
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import { floorBlock, parseHall } from '../src/plugins/museum/layout'
import { Interiors, MAX_ROOM_SIZE } from '../src/engine/world/Interiors'

describe('museum hall plan', () => {
  const file = JSON5.parse(readFileSync(new URL('../content/museum/museum.layouts.json5', import.meta.url), 'utf8')) as {
    entries: Array<{ id: string; rows: string[] }>
  }
  const hall = file.entries.find((e) => e.id === 'museum:hall')!
  const species = JSON5.parse(readFileSync(new URL('../content/collection/collection.species.json5', import.meta.url), 'utf8')) as {
    entries: Array<{ kind: string }>
  }
  const count = (kind: string) => species.entries.filter((s) => s.kind === kind).length

  it('has a slot for every species, and fits in a room', () => {
    const plan = parseHall(hall.rows)
    expect(plan.width).toBe(24)
    expect(plan.depth).toBe(22)
    expect(Math.max(plan.width, plan.depth)).toBeLessThanOrEqual(MAX_ROOM_SIZE)
    expect(plan.slots.fish.length).toBeGreaterThanOrEqual(count('fish'))
    expect(plan.slots.bug.length).toBeGreaterThanOrEqual(count('bug'))
    const minerals = JSON5.parse(readFileSync(new URL('../content/minerals/collection.species.json5', import.meta.url), 'utf8')) as { entries: unknown[] }
    expect(plan.slots.mineral.length).toBeGreaterThanOrEqual(minerals.entries.length)
    expect(plan.slots.fossil.length).toBeGreaterThanOrEqual(count('fossil'))
  })

  it('finds the entrance, doors, desk and blocked cells', () => {
    const plan = parseHall(hall.rows)
    expect(plan.spawn).toEqual({ x: 12, z: 20.5 })
    expect(plan.doors).toEqual([
      { x: 11, z: 21 },
      { x: 12, z: 21 },
    ])
    expect(plan.desks.length).toBe(4)
    expect(plan.curator).toEqual({ x: 12, z: 1.5 }) // behind the desk
    expect(plan.blocked.has('1,2')).toBe(true) // a fish tank
    expect(plan.blocked.has('11,20')).toBe(false) // where you appear
    expect(plan.slots.fish[0]).toEqual({ x: 1, z: 1 }) // reading order
  })

  it('rejects ragged plans and maps floors', () => {
    expect(() => parseHall(['###', '##'])).toThrow()
    expect(floorBlock('a', { '.': 'x:floor', a: 'x:carpet' })).toBe('x:carpet')
    expect(floorBlock('S', { '.': 'x:floor' })).toBe('x:floor')
  })
})

describe('interiors', () => {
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

  it('fits the museum plan in a room', () => {
    const area = new Interiors().area('museum')
    expect(area.w).toBeGreaterThanOrEqual(16)
    expect(area.d).toBeGreaterThanOrEqual(16)
  })
})
