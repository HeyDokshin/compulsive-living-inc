/** Others before the two of a talk: they fade while it is filmed, and come back. */
import { describe, expect, it } from 'vitest'
import { clearView } from '../../../src/plugins/cutscene/clearView'
import { before, passers } from '../../../src/plugins/cutscene/passers'
import type { Shot } from '../../../src/plugins/cutscene/shot'
import type { Entity, PluginApi } from '../../../src/sdk'

// filmed from +z: the two stand along x
const shot: Shot = { x: 0, y: 1, z: 0, yaw: 0, pitch: 12, zoom: 8, clip: 2 }
const a = { x: -0.7, z: 0 }
const b = { x: 0.7, z: 0 }
const looks = { facing: 24, cheat: 82, eyeHeight: 1 }
const lens = { half: 12, spread: Math.tan((11 * Math.PI) / 180) }

describe('who stands before the two', () => {
  it('is in the way when they hide a face or the cut would go through them, not beside, between or behind', () => {
    expect(before(shot, a, b, 0.7, 1)).toBe(true)
    expect(before(shot, a, b, -0.4, 0.8)).toBe(true)
    expect(before(shot, a, b, 4, 1.7)).toBe(true)
    // (all of them nearer than the cut: they are not drawn)
    expect(before(shot, a, b, 0.7, 3)).toBe(false)
    expect(before(shot, a, b, 2.2, 0.6)).toBe(false)
    expect(before(shot, a, b, 0, 0)).toBe(false)
    expect(before(shot, a, b, 0.7, -1)).toBe(false)
  })

  function crowd() {
    const person = (x: number, z: number) => ({ transform: { x, y: 0, z, rotY: 0 }, view: { visible: true } }) as unknown as Entity
    const [player, other, near, behind] = [person(a.x, a.z), person(b.x, b.z), person(0.7, 1), person(0.7, -1)] as const
    const drawn = new Map<unknown, number>()
    let made!: () => void
    const ready = new Promise<void>((done) => (made = done))
    const everyone = [player, other, near, behind]
    const api = {
      entities: { query: () => everyone },
      render: { models: { dissolve: (v: unknown, share: number) => void drawn.set(v, share), readyToDissolve: () => ready } },
    } as unknown as PluginApi
    const fade = passers(api, () => 0.25)
    const step = (s: Shot | null, frames = 30) => {
      for (let i = 0; i < frames; i++) fade(s, player, other, a, b, 1 / 60)
    }
    return { near, behind, drawn, step, made: () => (made(), ready) }
  }

  it('fades out bit by bit, alone, and is whole again after the talk', async () => {
    const { near, drawn, step, made } = crowd()
    // (whole until their look with holes is made: no stutter as the talk begins)
    step(shot, 6)
    expect(drawn.size).toBe(0)
    await made()
    step(shot, 6)
    expect(drawn.get(near.view)).toBeGreaterThan(0.3)
    expect(drawn.get(near.view)).toBeLessThan(0.9)
    step(shot)
    expect([...drawn]).toEqual([[near.view, 0]])
    near.view!.visible = true
    step(shot, 1)
    expect(near.view!.visible).toBe(false)
    step(null)
    expect(drawn.get(near.view)).toBe(1)
  })

  it('goes when they come before the two in the middle of it, and is back once they have passed', async () => {
    const { behind, drawn, step, made } = crowd()
    step(shot)
    behind.transform!.z = 1
    step(shot, 1)
    await made()
    step(shot)
    expect(drawn.get(behind.view)).toBe(0)
    behind.transform!.x = 3
    step(shot)
    expect(drawn.get(behind.view)).toBe(1)
  })

  it('counts when the side to film from is chosen: the two themselves do not, nor who is behind them', () => {
    const cost = (...others: { x: number; z: number }[]) => {
      const people = [a, b, ...others].map((t) => ({ transform: { ...t, y: 0 } }))
      const world = { surfaceY: () => 0, blockerAt: () => undefined, isSolid: () => false }
      const api = { world, interiors: { current: null }, entities: { query: () => people } } as unknown as PluginApi
      return clearView(api, looks, lens)(shot, { ...b, y: 0 }, { ...a, y: 0 })
    }
    expect(cost()).toBe(0)
    expect(cost({ x: 0.7, z: -1.2 })).toBe(0)
    expect(cost({ x: 0.7, z: 1.2 })).toBeGreaterThan(1)
  })

  it('a wall of the room is little of an obstacle (it goes low before the camera), a counter in it is one, and so is a wall outdoors', () => {
    const cost = (room: string | null, high: number) => {
      const world = { surfaceY: () => 0, blockerAt: () => undefined, isSolid: (_x: number, y: number, z: number) => z === 1 && y < high }
      const api = { world, interiors: { current: room }, entities: { query: () => [] } } as unknown as PluginApi
      return clearView(api, looks, lens)(shot, { ...b, y: 0 }, { ...a, y: 0 })
    }
    expect(cost('test:room', 4)).toBeGreaterThan(0)
    expect(cost('test:room', 4)).toBeLessThan(cost('test:room', 2) / 2)
    expect(cost(null, 4)).toBeGreaterThanOrEqual(cost('test:room', 2))
  })
})
