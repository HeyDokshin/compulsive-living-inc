import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import ladder from '../../../src/plugins/ladder'
import { climbAt } from '../../../src/plugins/ladder/climb'
import { fakeGame, STAND } from '../../helpers/fakeApi'

describe('climbing a ladder', () => {
  const ledge = { x: 4.5, z: 6.5, dx: 1, dz: 0, low: 8, high: 10 }
  const at = (up: boolean, k: number) => climbAt(ledge, up, up ? { x: 4.2, y: 8, z: 6.5 } : { x: 5.5, y: 10, z: 6.5 }, k, { x: 0, y: 0, z: 0 })
  it('starts where one stands and ends in the middle of the other cell', () => {
    expect(at(true, 0)).toEqual({ x: 4.2, y: 8, z: 6.5 })
    expect(at(true, 1)).toEqual({ x: 5.5, y: 10, z: 6.5 })
    expect(at(false, 0)).toEqual({ x: 5.5, y: 10, z: 6.5 })
    expect(at(false, 1)).toEqual({ x: 4.5, y: 8, z: 6.5 })
  })
  it('goes straight up along the wall, never jumping', () => {
    let last = at(true, 0)
    for (let i = 1; i <= 200; i++) {
      const p = at(true, i / 200)
      expect(Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z)).toBeLessThan(0.06)
      expect(p.y).toBeGreaterThanOrEqual(last.y)
      last = p
    }
  })
})

describe('the thing in the hand', () => {
  it('is put away for the climb and taken out again at the end of it', () => {
    const g = fakeGame()
    const stow = vi.fn()
    g.services['items:held'] = { stow }
    // a ledge two blocks high to the east of x = 11
    g.api.world = { ...(g.api.world as object), surfaceY: (x: number) => (x >= 11 ? STAND + 2 : STAND) }
    g.api.interiors = { current: null, outdoors: true }
    g.api.render = { add: <O>(o: O) => o, ground: { lift: () => 0 }, models: { voxel: () => new THREE.Object3D() } }
    let climb!: (tick: { dt: number }) => void
    g.api.systems = { add: (system: { run: typeof climb }) => void (climb = system.run) }
    g.items({ id: 'ladder:portable', tags: ['ladder:portable'] })
    g.load(ladder)
    const actor = Object.assign(g.player(1), { biped: { speed: 0 } })
    g.act('ladder:climb', { actor, held: 'ladder:portable', x: 11, y: STAND, z: 10 })
    expect(stow.mock.calls).toEqual([[actor, true]])
    for (let i = 0; i < 20; i++) climb({ dt: 0.1 })
    expect(stow.mock.calls).toEqual([[actor, true]])
    for (let i = 0; i < 20; i++) climb({ dt: 0.1 })
    expect(actor.transform!.y).toBe(STAND + 2)
    expect(stow.mock.calls).toEqual([
      [actor, true],
      [actor, false],
    ])
  })
})
