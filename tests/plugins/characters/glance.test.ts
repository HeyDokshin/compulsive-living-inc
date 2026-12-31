/** Whom the hero glances at: whoever is nearest, but nobody through a wall. */
import { expect, it, vi } from 'vitest'
import characters from '../../../src/plugins/characters/index'
import type { Entity } from '../../../src/sdk'
import { fakeGame } from '../../helpers/fakeApi'

/** The hero at x = 0 with a fox `apart` blocks to the right, on the ground at y = 5; `wall`: what is solid. */
function pair(apart: number) {
  const g = fakeGame()
  const state = { wall: (_x: number, _y: number, _z: number) => false, house: undefined as Entity | undefined }
  let biped: (c: { dt: number }) => void = () => undefined
  const someone = (x: number, more: object) => {
    const position = { x, y: 5, z: 0.5 }
    return { transform: { ...position, rotY: 0 }, view: { position, visible: true }, biped: { speed: 0 }, ...more } as unknown as Entity
  }
  const hero = someone(0.5, { player: {} })
  const fox = someone(0.5 + apart, { villager: {} })
  let looks: unknown
  const none = () => undefined
  const clips = { holding: false, has: () => false, loop: () => false, once: none, rest: none, gait: none, grab: none, glad: none }
  Object.assign(g.api, {
    systems: { add: (s: { id: string; run: typeof biped }) => void (s.id === 'biped' && (biped = s.run)) },
    render: { models: { skinned: (view: object) => ({ ...clips, gaze: (at: unknown) => void (view === hero.view && (looks = at)) }) } },
    placement: { mark: none },
    components: { define: none },
  })
  const isSolid = vi.fn((x: number, y: number, z: number) => state.wall(x, y, z))
  Object.assign(g.api.world!, { isSolid, blockerAt: (x: number) => (x === 2 ? state.house : undefined) })
  Object.assign(g.api.entities as object, { query: () => [hero, fox], player: () => hero })
  g.load(characters as never)
  const run = (seconds: number) => {
    for (let t = 0; t < seconds - 1e-9; t += 1 / 60) biped({ dt: 1 / 60 })
    return looks
  }
  return { state, isSolid, fox, run }
}

it('looks at who is near, over a counter too, and not through a wall; when there is no wall any more, again', () => {
  const { state, fox, run } = pair(3)
  const face = fox.view!.position
  expect(run(1)).toBe(face)
  state.wall = (x, y) => x === 2 && y === 5
  expect(run(1)).toBe(face)
  state.wall = (x) => x === 2
  expect(run(1)).toBeNull()
  state.wall = () => false
  expect(run(1)).toBe(face)
})

it('not through a house, but over furniture and past a tree', () => {
  const { state, fox, run } = pair(3)
  state.house = { blocker: { w: 1, d: 4, h: 3 } } as Entity
  expect(run(1)).toBeNull()
  state.house = { blocker: { w: 1, d: 1, h: 2, loose: true } } as Entity
  expect(run(1)).toBe(fox.view!.position)
  state.house = { blocker: {} } as Entity
  expect(run(1)).toBe(fox.view!.position)
})

it('asks now and then, and never about someone too far off to be looked at', () => {
  const near = pair(3)
  near.run(1)
  near.isSolid.mockClear()
  near.run(1)
  expect(near.isSolid.mock.calls.length).toBeGreaterThan(0)
  expect(near.isSolid.mock.calls.length).toBeLessThan(60)
  const far = pair(9)
  far.run(1)
  expect(far.isSolid).not.toHaveBeenCalled()
})
