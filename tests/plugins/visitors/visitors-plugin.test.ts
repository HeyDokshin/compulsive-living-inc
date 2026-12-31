/**
 * Visitors as a plugin: one of the story is put somewhere (once: put again, they move), leads the player and
 * waits when the player falls behind, and nobody of the story is left about when an island is loaded.
 */
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import visitors, { type Visitors } from '../../../src/plugins/visitors'
import { fakeGame, nothing, STAND } from '../../helpers/fakeApi'

type System = { id: string; run(ctx: { dt: number; time: number }): void }

const models = { breadth: ({ ref }: { ref?: string }) => (ref ? { side: 0.47, front: 0.3 } : null) }

function withVisitors(interiors: object = { current: null, roomAt: () => null }) {
  const g = fakeGame()
  const systems: System[] = []
  Object.assign(g.api, {
    interiors,
    systems: { add: (s: System) => void systems.push(s) },
    walk: {
      // straight along the row to the goal
      path: (from: { x: number; z: number }, opts: { to: { x: number; z: number } }) =>
        Array.from({ length: opts.to.x - from.x }, (_, i) => ({ x: from.x + i + 1, z: from.z })),
      floorAt: () => STAND,
    },
    render: new Proxy({ three: THREE, models }, { get: (o, k) => (k in o ? o[k as never] : nothing) }),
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

  it('has a round shade as wide as the one it is under', () => {
    const g = withVisitors()
    const kapa = g.people.put('kapa', { x: 10.5, y: STAND, z: 10.5, rotY: 0 })!
    expect(kapa.model).toMatchObject({ shape: 'skinned', ref: 'onboarding:kapa' })
    expect(kapa.blobShadow!.radius).toBe(0.47)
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

  it('walks in the place that is played: on in a room, not on an island left outside', () => {
    const g = withVisitors({ current: 'a:room', roomAt: (x: number) => (x >= 100 ? 'a:room' : null) })
    const h = g.people
    h.put('kapa', { x: 100.5, y: STAND, z: 10.5, rotY: 0 })
    h.put('osya', { x: 10.5, y: STAND, z: 10.5, rotY: 0 })
    g.player(1).transform!.x = 101
    expect([h.busy('kapa'), h.busy('osya')]).toEqual([false, false])
    h.lead('kapa', { x: 103, z: 10 })
    h.lead('osya', { x: 13, z: 10 })
    expect(h.busy('kapa')).toBe(true)
    g.walk(3)
    expect(h.get('kapa')!.transform!.x).toBe(103.5)
    expect(h.get('osya')!.transform!.x).toBe(10.5)
    expect([h.busy('kapa'), h.busy('osya')]).toEqual([false, true])
  })
})
