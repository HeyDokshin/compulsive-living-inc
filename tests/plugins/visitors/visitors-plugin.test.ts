/**
 * Visitors as a plugin: one of the story is put somewhere (once: put again, they move), leads the player and
 * waits when the player falls behind, and nobody of the story is left about when an island is loaded.
 */
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import visitors, { type Visitors } from '../../../src/plugins/visitors'
import type { Entity } from '../../../src/sdk'
import { fakeGame, nothing, STAND } from '../../helpers/fakeApi'

type System = { id: string; run(ctx: { dt: number; time: number }): void }

function withVisitors() {
  const g = fakeGame()
  const systems: System[] = []
  Object.assign((g.api.entities as { world: object }).world, { has: (e: Entity) => g.entities.has(e) })
  Object.assign(g.api, {
    systems: { add: (s: System) => void systems.push(s) },
    walk: {
      // straight along the row to the goal
      path: (from: { x: number; z: number }, opts: { to: { x: number; z: number } }) =>
        Array.from({ length: opts.to.x - from.x }, (_, i) => ({ x: from.x + i + 1, z: from.z })),
      floorAt: () => STAND,
    },
    render: new Proxy({ three: THREE }, { get: (o, k) => (k in o ? o[k as never] : nothing) }),
  })
  g.load(visitors)
  const people = g.services['visitors:people'] as Visitors
  const walk = (seconds: number) => {
    for (let t = 0; t < seconds; t += 0.1) systems.find((s) => s.id === 'walk')!.run({ dt: 0.1, time: 0 })
  }
  const about = () => [...g.entities].filter((e) => e.visitor).map((e) => e.visitor!.id)
  return { ...g, people, walk, about }
}

describe('visitors plugin', () => {
  it('one is put once (put again, moved), and none are left about when an island loads', () => {
    const g = withVisitors()
    expect(g.people.put('nobody', { x: 1, y: STAND, z: 1, rotY: 0 })).toBeUndefined()
    const kapa = g.people.put('kapa', { x: 10.5, y: STAND, z: 10.5, rotY: 0 })!
    expect(kapa).toMatchObject({ name: 'Капа', visitor: { id: 'kapa' } })
    g.people.put('kapa', { x: 20.5, y: STAND, z: 10.5, rotY: 0 })
    expect(g.about()).toEqual(['kapa'])
    expect(g.people.get('kapa')!.transform!.x).toBe(20.5)
    g.people.put('osya', { x: 5.5, y: STAND, z: 5.5, rotY: 0 })
    g.spawn({ visitor: { id: 'mira' } }) // one of an older save
    g.events.emit('session:started', { loaded: true, slot: 'test' } as never)
    expect(g.about()).toEqual([])
    expect(g.people.get('kapa')).toBeUndefined()
  })

  it('leads the player and waits when they fall behind', () => {
    const g = withVisitors()
    const me = g.player(1)
    g.people.put('kapa', { x: 10.5, y: STAND, z: 10.5, rotY: 0 })
    expect(g.people.lead('kapa', { x: 20, z: 10 })).toBe(true)
    expect(g.people.there('kapa')).toBe(false)
    g.walk(1)
    const kapa = g.people.get('kapa')!.transform!
    expect(kapa.x).toBeGreaterThan(12)

    // the player stays where they were: she stops once they are far behind
    g.walk(3)
    const stopped = kapa.x
    expect(stopped - me.transform!.x).toBeLessThan(8)
    g.walk(2)
    expect(kapa.x).toBe(stopped)

    // the player catches up: on she goes, to the end
    me.transform!.x = stopped
    g.walk(5)
    expect(kapa.x).toBe(20.5)
    expect(g.people.there('kapa')).toBe(true)
  })
})
