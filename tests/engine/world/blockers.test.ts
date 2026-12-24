/** What stands in the way: a building is found from any of its cells, wherever it has moved to. */
import { describe, expect, it } from 'vitest'
import { Entities } from '../../../src/engine/ecs/Entities'
import { EventBus } from '../../../src/engine/events/EventBus'
import { Hooks } from '../../../src/engine/events/Hooks'
import { Registry } from '../../../src/engine/registry/Registry'
import { Blockers } from '../../../src/engine/world/Blockers'
import type { GameEvents, GameHooks, PrefabDef } from '../../../src/engine/types'

describe('Blockers', () => {
  it('finds a building from any cell, also after it moved', () => {
    const ents = new Entities(new Registry<PrefabDef>('prefabs'), new EventBus<GameEvents>(), new Hooks<GameHooks>())
    const b = new Blockers(ents)
    const e = ents.spawn({ transform: { x: 5, y: 2, z: 5, rotY: 0 }, blocker: { w: 2, d: 2, h: 3 } })
    expect(b.at(4, 4)).toBe(e)
    expect(b.at(5, 5)).toBe(e)
    expect(b.at(6, 5)).toBeUndefined()
    expect(b.isBlocked(4, 3, 5)).toBe(true)
    expect(b.isBlocked(4, 9, 5)).toBe(false)
    e.transform!.x = 12
    b.update(e)
    expect(b.at(4, 4)).toBeUndefined()
    expect(b.at(11, 4)).toBe(e)
  })

  it('index multi-cell footprints and follow despawns', () => {
    const entities = new Entities(new Registry<PrefabDef>('prefabs'), new EventBus<GameEvents>(), new Hooks<GameHooks>())
    const blockers = new Blockers(entities)
    const tree = entities.spawn({ transform: { x: 3.5, y: 10, z: 3.5, rotY: 0 }, blocker: { w: 1, d: 1, h: 3 } })
    const hall = entities.spawn({ transform: { x: 12.5, y: 10, z: 22.5, rotY: 0 }, blocker: { w: 5, d: 5, h: 6 } })
    expect(blockers.at(3, 3)).toBe(tree)
    expect(blockers.at(4, 3)).toBeUndefined()
    // 5×5 around (12.5, 22.5): x 10..14, z 20..24
    expect(blockers.at(10, 20)).toBe(hall)
    expect(blockers.at(14, 24)).toBe(hall)
    expect(blockers.at(15, 24)).toBeUndefined()
    expect(blockers.isBlocked(12, 10, 22)).toBe(true)
    expect(blockers.isBlocked(12, 17, 22)).toBe(false) // above the roof
    entities.despawn(hall)
    expect(blockers.at(12, 22)).toBeUndefined()
    expect(blockers.at(3, 3)).toBe(tree)
  })
})
