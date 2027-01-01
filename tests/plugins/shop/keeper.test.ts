/** Тоша behind her counter does with nothing to do what the shop's config says she likes. */
import type * as THREE from 'three'
import { afterAll, expect, it, vi } from 'vitest'
import shop from '../../../src/plugins/shop'
import type { Habits } from '../../../src/shared/idle'
import { nothing } from '../../helpers/fakeApi'
import { EVEN, sunlit } from '../../helpers/sunlit'

afterAll(() => void vi.unstubAllGlobals())

it('is put there with her own habits', () => {
  // (the price tags on the shelves are drawn in the page's font)
  vi.stubGlobal('getComputedStyle', () => ({ fontFamily: '' }))
  const { g, systems } = sunlit(12, EVEN)
  const interiors = { current: 'shop:room', area: () => ({ x: 0, z: 0, w: 16, d: 16 }), roomAt: () => null }
  Object.assign(g.api, { interiors: new Proxy(interiors, { get: (t, k) => (k in t ? t[k as never] : nothing) }) })
  Object.assign(g.api.world as object, { setBlock: () => true, blockerAt: () => undefined, pickThrough: () => () => {} })
  const told: (Habits | null)[] = []
  g.services['characters:pose'] = { habits: (_: object, habits: Habits | null) => void told.push(habits), placed: () => {} }
  g.load(shop as never)
  g.events.emit('interior:changed', { id: 'shop:room' })
  systems.shopRoom!({ dt: 0.016 })
  expect(told).toHaveLength(1)
  // (an apron to dust and shelves to look over)
  expect(told[0]!.moves!.brush).toBeGreaterThan(1)
  expect(told[0]!.moves!.peer).toBeGreaterThan(1)
})

/** The shop with the player in it, and its frames. */
function inTheShop() {
  vi.stubGlobal('getComputedStyle', () => ({ fontFamily: '' }))
  const { g, systems } = sunlit(12, EVEN)
  const interiors = { current: 'shop:room', area: () => ({ x: 0, z: 0, w: 12, d: 10 }), roomAt: () => null }
  Object.assign(g.api, { interiors: new Proxy(interiors, { get: (t, k) => (k in t ? t[k as never] : nothing) }) })
  const blocks = new Map<string, string>()
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`
  Object.assign(g.api.world as object, {
    AIR: 'air',
    getBlock: (x: number, y: number, z: number) => blocks.get(key(x, y, z)) ?? 'air',
    setBlock: (x: number, y: number, z: number, id: string) => (blocks.set(key(x, y, z), id), true),
    blockerAt: () => undefined,
    pickThrough: () => () => {},
  })
  let who: (() => THREE.Object3D | null) | undefined
  g.services['cutscene:talk'] = { conversation: (_: string, fn: typeof who) => void (who = fn), with: () => false, active: false }
  const { transform: player } = g.player(1)
  Object.assign(player!, { x: 9.5, y: 9, z: 5.5, rotY: 0 })
  g.load(shop as never)
  g.events.emit('interior:changed', { id: 'shop:room' })
  const frames = (seconds: number) => {
    for (let i = 0; i < seconds * 60; i++) systems.shopRoom!({ dt: 1 / 60 })
  }
  return { g, systems, player: player!, frames, who: () => who!() }
}

it('comes across the shop when called, and serves from behind her till whoever stands before it', () => {
  const { g, player, frames, who } = inTheShop()
  frames(4)
  const tosha = who()!
  const apart = () => Math.hypot(tosha.position.x - player.x, tosha.position.z - player.z)
  expect(apart()).toBeLessThan(1.8)
  // to the other end of the shop in one go: the talk waits until she is there
  Object.assign(player, { x: 2.5, z: 5.5 })
  g.events.emit('ui:opened', { id: 'shop:counter' })
  frames(0.1)
  expect(who()).toBeNull()
  frames(3)
  expect(apart()).toBeLessThan(1.8)
  expect(who()).toBe(tosha)
  g.events.emit('ui:closed', { id: 'shop:counter' })
  // before the till: she goes round behind it
  Object.assign(player, { x: 5.2, z: 4.5 })
  frames(5)
  expect(tosha.position.x).toBeCloseTo(5.2, 1)
  expect(tosha.position.z).toBeCloseTo(2.5, 1)
  expect(who()).toBe(tosha)
})

it('shuts nobody in behind the till: cornered, she lets the player past', () => {
  const { systems, player, frames, who } = inTheShop()
  Object.assign(player, { x: 7.5, z: 4.5 })
  frames(5)
  const tosha = who()!
  // in behind the till from the other end, with her ahead, and out round the corner she is pushed into
  Object.assign(player, { x: 7.5, z: 2.5 })
  tosha.position.set(6.5, tosha.position.y, 2.5)
  const walk = (x: number, z: number) => {
    for (let i = 0; i < 300; i++) {
      const d = Math.hypot(x - player.x, z - player.z)
      if (d < 0.1) return true
      const step = Math.min(d, 3.5 / 60) / d
      player.x += (x - player.x) * step
      player.z += (z - player.z) * step
      systems.shopRoom!({ dt: 1 / 60 })
      systems.shopKeeperBody!({ dt: 1 / 60 })
    }
    return false
  }
  expect(walk(2.5, 2.5)).toBe(true)
  expect(walk(2.5, 4.5)).toBe(true)
})
