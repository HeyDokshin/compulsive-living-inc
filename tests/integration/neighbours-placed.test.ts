/** Neighbours a scene puts where it needs them: from their beds, from the road, and home again. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import { clock, goInto, having, headlessIsland, lawnOf, playerOf, service } from '../helpers/headlessIsland'

afterEach(() => void vi.useRealTimers())

const PLACE = { x: 0, z: 0 }
async function island(hour: number) {
  clock(2026, 5, 1, hour)
  const g = await headlessIsland()
  const lawn = lawnOf(g, 3)
  Object.assign(PLACE, { x: lawn.x + 1, z: lawn.z + 1 })
  // the player is out of everybody's way
  Object.assign(playerOf(g).transform!, { x: 4.5, z: 4.5 })
  g.tick(120)
  return g
}
const bodies = (g: HeadlessGame) => having(g, 'villager')
const homeOf = (g: HeadlessGame, id: string) => having(g, 'villagerHome').find((e) => e.villagerHome!.id === id)!
const near = (g: HeadlessGame, id: string) => {
  const t = service(g, 'villagers:bond').body(id)!.transform!
  const h = homeOf(g, id).transform!
  return Math.hypot(t.x - h.x, t.z - h.z) < 0.01
}
const isAt = (g: HeadlessGame, id: string) => {
  const t = service(g, 'villagers:bond').body(id)!.transform!
  return Math.floor(t.x) === PLACE.x && Math.floor(t.z) === PLACE.z
}

beforeEach(() => void Object.assign(PLACE, { x: 0, z: 0 }))

it('one asleep is put out of bed, stays while held, looks where told, and goes home afterwards', async () => {
  const g = await island(2)
  const bond = service(g, 'villagers:bond')
  const id = bodies(g)
    .map((e) => e.villager!.id)
    .find((x) => near(g, x))!
  expect(id, 'somebody sleeps at two at night').toBeTruthy()
  const at = { x: PLACE.x + 10.5, z: PLACE.z + 0.5 }
  expect(bond.put(id, PLACE)).toBe(true)
  bond.hold(id, true, at)
  g.tick(300)
  expect(isAt(g, id)).toBe(true)
  expect(bond.body(id)!.transform!.rotY).toBeCloseTo(Math.PI / 2)
  // held on without a word about where: the player, as in any scene
  bond.hold(id, true)
  g.tick(300)
  const t = bond.body(id)!.transform!
  const p = playerOf(g).transform!
  expect(Math.sin(t.rotY - Math.atan2(p.x - t.x, p.z - t.z))).toBeCloseTo(0)
  bond.hold(id, false)
  g.tick(300)
  expect(isAt(g, id)).toBe(false)
}, 60_000)

it('one on the way somewhere does not go back to the road', async () => {
  const g = await island(12)
  const bond = service(g, 'villagers:bond')
  // somebody walking now
  let id: string | undefined
  for (let i = 0; i < 100 && !id; i++) {
    g.tick(10)
    id = bodies(g).find((e) => (e.biped?.speed ?? 0) > 0.3)?.villager!.id
  }
  expect(id, 'somebody walks at noon').toBeTruthy()
  bond.hold(id!, true)
  bond.put(id!, PLACE)
  g.tick(300)
  expect(isAt(g, id!)).toBe(true)
  // let go at once put, they think again from there
  bond.hold(id!, false)
  g.tick(5)
  expect(isAt(g, id!)).toBe(true)
}, 60_000)

it('without a place it is their own doorstep; nobody is put who is not here, or while the island waits', async () => {
  const g = await island(12)
  const bond = service(g, 'villagers:bond')
  const id = bodies(g)[0]!.villager!.id
  bond.put(id, PLACE)
  bond.hold(id, true)
  g.tick(5)
  expect(isAt(g, id)).toBe(true)
  expect(bond.put(id)).toBe(true)
  g.tick(5)
  const t = bond.body(id)!.transform!
  const h = homeOf(g, id)
  expect(Math.hypot(t.x - h.transform!.x, t.z - h.transform!.z)).toBeLessThan((h.blocker?.d ?? 2) / 2 + 2)
  expect(g.blockers.at(Math.floor(t.x), Math.floor(t.z))).toBeFalsy()
  expect(bond.put('villagers:nobody', PLACE)).toBe(false)
  goInto(g, 'house:home')
  expect(bond.put(id, PLACE)).toBe(false)
  goInto(g, null)
  expect(bond.put(id, PLACE)).toBe(true)
}, 60_000)
