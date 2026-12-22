/** Components given to and taken from a living entity: checked like a spawn's, and seen by queries. */
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { Entities } from '../../../src/engine/ecs/Entities'
import { EventBus } from '../../../src/engine/events/EventBus'
import { Hooks } from '../../../src/engine/events/Hooks'
import { Registry } from '../../../src/engine/registry/Registry'
import type { Entity } from '../../../src/engine/types'

const entities = () => new Entities(new Registry('prefabs') as never, new EventBus() as never, new Hooks() as never)
const jars = (e: Entity) => (e as { hive?: { jars: number } }).hive

describe('a component set on an entity', () => {
  it('is checked against its schema, defaults filled in', () => {
    const ents = entities()
    ents.define('hive', 'bees', z.object({ jars: z.number().int().default(0) }))
    const e = ents.spawn({ transform: { x: 0, y: 0, z: 0, rotY: 0 } })
    ents.set(e, 'hive' as never, {} as never)
    expect(jars(e)).toEqual({ jars: 0 })
    expect(() => ents.set(e, 'hive' as never, { jars: 'many' } as never)).toThrow('Component "hive" is invalid')
    expect(jars(e)).toEqual({ jars: 0 })
  })

  it('takes the place of the one it had, and queries see the entity leave and come back', () => {
    const ents = entities()
    const e = ents.spawn({ transform: { x: 0, y: 0, z: 0, rotY: 0 }, blocker: { w: 1, d: 1 } })
    const solid = ents.world.with('blocker', 'transform')
    const seen: string[] = []
    solid.onEntityAdded.subscribe(() => seen.push('in'))
    solid.onEntityRemoved.subscribe(() => seen.push('out'))
    seen.length = 0 // (a query tells of what it already holds when first listened to)
    ents.set(e, 'blocker', { w: 3, d: 2 })
    expect(e.blocker).toMatchObject({ w: 3, d: 2 })
    expect(seen).toEqual(['out', 'in'])
    expect([...solid]).toEqual([e])
  })

  it('taken away, leaves the queries that asked for it', () => {
    const ents = entities()
    const e = ents.spawn({ transform: { x: 0, y: 0, z: 0, rotY: 0 }, blocker: { w: 1, d: 1 } })
    ents.unset(e, 'blocker')
    expect(e.blocker).toBeUndefined()
    expect(ents.world.with('blocker').size).toBe(0)
    expect(ents.world.has(e)).toBe(true)
  })
})
