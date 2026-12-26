/** Doors as a plugin: open before the screen is covered, shut behind who comes out, shutters over the windows at night. */
import { expect, it } from 'vitest'
import doors from '../../../src/plugins/doors'
import type { Entity } from '../../../src/engine/types'
import { fakeGame } from '../../helpers/fakeApi'

const Y = Math.PI

function village(hour: number) {
  const g = fakeGame()
  g.time.hour = hour
  g.registry('models').register(
    {
      id: 'a:house',
      scale: 0.125,
      mesh: { shutters: true },
      cut: {
        door: {
          outline: [
            [-4, 0],
            [4, 0],
            [4, 9],
            [-4, 9],
          ],
          hinge: [-4, 0, 16],
          open: [0, 1.25, 0],
        },
      },
    } as never,
    'test',
  )
  const house = g.spawn({ model: { shape: 'voxel', ref: 'a:house' }, transform: { x: 20, y: 5, z: 20, rotY: 0 } })
  const player = g.spawn({ player: {}, transform: { x: 20, y: 5, z: 23, rotY: 0 } })
  const parts = new Map<string, number>()
  let run = (_: { dt: number }) => {}
  const interiors = { current: null as string | null, changing: false }
  Object.assign(g.api, {
    interiors,
    systems: { add: (s: { run: typeof run }) => void (run = s.run) },
    audio: { play: () => {} },
    onDispose: () => {},
    render: {
      inView: () => true,
      views: { turn: (_e: Entity, part: string | null, _x?: number, y = 0) => (part === null ? parts.clear() : void parts.set(part, y)) },
    },
  })
  g.load(doors as never)
  return {
    g,
    house,
    player,
    parts,
    interiors,
    wait: (seconds: number) => {
      for (let t = 0; t < seconds; t += 1 / 60) run({ dt: 1 / 60 })
    },
    set: () => g.hooks.run('interior:way', 0, { actor: player, to: 'a:room' }),
    go: (id: string | null) => {
      interiors.current = id
      g.events.emit('interior:changed', { id })
    },
  }
}

it('opens before the screen is covered, holds the player there, and shuts behind them', () => {
  const v = village(12)
  v.wait(0.1)
  v.interiors.changing = true
  expect(v.set()).toBeGreaterThan(0.2)
  expect(v.g.api.control!.locked).toBe(true)
  v.wait(0.5)
  expect(v.parts.get('door')).toBeGreaterThan(0.8)
  v.go('a:room')
  expect(v.g.api.control!.locked).toBe(false)
  v.wait(1)
  // out again: it stands open, then swings to, and the house is drawn whole once more
  v.go(null)
  expect(v.parts.get('door')).toBeCloseTo(1.25)
  v.wait(0.5)
  expect(v.parts.get('door')).toBeGreaterThan(1)
  v.wait(4)
  expect(v.parts.size).toBe(0)
})

it('nobody waits at a door that is far, and a way that came to nothing lets them go', () => {
  const v = village(12)
  v.wait(0.1)
  v.interiors.changing = true
  v.set()
  v.interiors.changing = false
  v.wait(4)
  expect(v.g.api.control!.locked).toBe(false)
  expect(v.parts.size).toBe(0)
  v.player.transform!.x = 40
  expect(v.set()).toBe(0)
})

it('shutters swing over the windows in the evening, and are shut at once on an island opened at night', () => {
  const v = village(21)
  v.wait(1)
  expect(v.parts.get('shutters') ?? 0).toBe(0)
  v.g.time.hour = 23.5
  v.wait(0.3)
  expect(v.parts.get('shutters')).toBeGreaterThan(0)
  expect(v.parts.get('shutters')).toBeLessThan(Y)
  v.wait(5)
  expect(v.parts.get('shutters')).toBeCloseTo(Y)
  v.g.time.hour = 9
  v.wait(8)
  expect(v.parts.size).toBe(0)
  const night = village(1)
  night.wait(1 / 60)
  expect(night.parts.get('shutters')).toBeCloseTo(Y)
})

it('a neighbour is told how long the door takes to open, and it stays open till they are through', () => {
  const v = village(12)
  v.wait(0.1)
  const way = v.g.services['doors:way'] as { pass(e: Entity): number }
  const opens = way.pass(v.house)
  expect(opens).toBeGreaterThan(0.2)
  v.wait(opens)
  expect(v.parts.get('door')).toBeGreaterThan(0.8)
  v.wait(0.5)
  expect(v.parts.get('door')).toBeGreaterThan(1)
  v.wait(4)
  expect(v.parts.size).toBe(0)
  // no door, nothing to wait for
  expect(way.pass(v.player)).toBe(0)
})
