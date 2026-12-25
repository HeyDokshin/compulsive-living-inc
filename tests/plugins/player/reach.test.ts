/** Picking things up in the real game: by the keys and by a click, the player turns to the thing, and it goes when the hand is there. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Entity } from '../../../src/engine/types'
import { realIsland } from '../../helpers/realIsland'
import { hold, lawnOf, service } from '../../helpers/headlessIsland'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 12))
})
afterEach(() => void vi.useRealTimers())

/** When the hands are at the ground (s): the skinned player's own moment, there being no body here. */
const HIT = 0.3
const degrees = (rad: number) => (Math.abs(Math.atan2(Math.sin(rad), Math.cos(rad))) * 180) / Math.PI

async function onLawn() {
  const island = await realIsland()
  const { game, player } = island
  const lawn = lawnOf(game, 7)
  const [x, z] = [lawn.x + 3, lawn.z + 3]
  const t = player.transform!
  player.view!.userData.skinned = { hit: (name: string) => (name === 'pickup' ? HIT : 0) }
  const cursor = game.scheduler.list().find((s) => s.id === 'player:cursor')!
  /** The player in the middle of the lawn, looking that way. */
  const stand = (rotY = 0) => {
    Object.assign(t, { x: x + 0.5, y: lawn.y, z: z + 0.5, rotY })
    player.view!.position.set(t.x, t.y, t.z)
    game.input.pointer.inside = false
    cursor.run({ dt: 1 / 60 } as never)
  }
  const drop = (dx: number, dz: number, id = 'core:stone') => service(game, 'items:inventory').spawnDrop(id, 1, x + 0.5 + dx, lawn.y, z + 0.5 + dz)
  const off = (e: Entity) => degrees(Math.atan2(e.transform!.x - t.x, e.transform!.z - t.z) - t.rotY)
  /** Tick by tick till the move is over: how far from facing the thing the player is as the bend begins, and as the thing goes; how long both take. */
  const record = (e: Entity) => {
    const at = { ...e.transform! }
    const run = { began: -1, went: -1, beganOff: NaN, wentOff: NaN }
    for (let i = 1; i <= 80; i++) {
      game.tick(1)
      // (the pictures' part, which takes the move on, does not run here)
      const act = player.biped!.action
      if (act && run.began < 0) Object.assign(run, { began: i, beganOff: off({ transform: at } as Entity) })
      if (!game.entities.world.entities.includes(e)) {
        Object.assign(run, { went: i, wentOff: off({ transform: at } as Entity) })
        break
      }
    }
    game.tick(1)
    player.biped!.action = null
    return run
  }
  hold(game, 'core:shovel')
  return { ...island, lawn, x, z, t, stand, drop, record }
}

const AROUND = [[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]] as const // prettier-ignore

describe('picking up what lies near', () => {
  it('F: whichever way it lies, the player turns to it before bending, and it goes when the hand is there', async () => {
    const { stand, drop, record, press } = await onLawn()
    for (const [dx, dz] of AROUND) {
      stand(0)
      const e = drop(dx * 0.9, dz * 0.9)
      press('player:pickUp')
      const run = record(e)
      const name = `at ${dx}, ${dz}`
      expect(run.went, name).toBeGreaterThan(0)
      expect(run.beganOff, name).toBeLessThan(5)
      expect(run.wentOff, name).toBeLessThan(5)
      expect(run.went - run.began, name).toBeGreaterThanOrEqual(5)
      expect(run.began, name).toBeLessThanOrEqual(6)
    }
  }, 60_000)

  it('also on the run: the player stops and faces it', async () => {
    const { stand, drop, record, press, player } = await onLawn()
    stand(0)
    const e = drop(-0.9, 0.2)
    Object.assign(player.player!, { vx: 0, vz: 3.3 })
    press('player:pickUp')
    const run = record(e)
    expect(run.went).toBeGreaterThan(0)
    expect(run.wentOff).toBeLessThan(5)
  }, 60_000)

  it('E: the thing in front, off to a side of its cell', async () => {
    const { stand, drop, record, press, game } = await onLawn()
    stand(0)
    const e = drop(0.4, 0.75)
    press('player:use', 1)
    game.tick(1)
    const run = record(e)
    expect(run.went).toBeGreaterThan(0)
    expect(run.wentOff).toBeLessThan(5)
  }, 60_000)

  it('a click: walks up from anywhere, turns, bends, and only then it goes', async () => {
    const { stand, drop, record, look, press, game } = await onLawn()
    // the middle of the picture is the very ground looked at
    game.engineConfig.camera.focusHeight = 0
    for (const [dx, dz] of AROUND) {
      stand(0)
      const e = drop(dx * 2, dz * 2)
      look('top', dx * 2, dz * 2)
      press('player:click', 1)
      const run = record(e)
      const name = `at ${dx * 2}, ${dz * 2}`
      expect(run.went, name).toBeGreaterThan(0)
      expect(run.beganOff, name).toBeLessThan(5)
      expect(run.wentOff, name).toBeLessThan(5)
      expect(run.went - run.began, name).toBeGreaterThanOrEqual(5)
      game.tick(5)
    }
  }, 60_000)

  it('of several beside, the nearest in front goes first; behind the back comes last', async () => {
    const { stand, drop, press, record, game } = await onLawn()
    const left = () => things.filter((e) => game.entities.world.entities.includes(e.e)).map((e) => e.name)
    stand(0)
    const things = [
      { name: 'behind', e: drop(0, -0.8) },
      { name: 'right', e: drop(0.9, 0) },
      { name: 'ahead and right', e: drop(0.8, 0.8) },
    ]
    for (const [turn, rest] of [
      ['ahead and right', ['behind', 'right']],
      ['right', ['behind']],
      ['behind', []],
    ] as const) {
      stand(0)
      press('player:pickUp')
      record(things.find((t) => t.name === turn)!.e)
      expect(left()).toEqual(rest)
    }
  }, 60_000)

  it('F passes over a crop that is not ripe yet: what lies beside is picked up', async () => {
    const { stand, press, record, game, lawn, x, z } = await onLawn()
    stand(0)
    game.entities.spawn({ transform: { x: x + 0.5, y: lawn.y, z: z + 1.5, rotY: 0 }, crop: { crop: 'farm:carrot', stage: 1, days: 0, watered: -1 } } as never)
    const e = service(game, 'items:inventory').spawnDrop('core:stone', 1, x + 1.4, lawn.y, z + 0.5)
    press('player:pickUp')
    expect(record(e).went).toBeGreaterThan(0)
  }, 60_000)

  it('eating what is in the hands turns the player nowhere', async () => {
    const { stand, press, game, t, player } = await onLawn()
    hold(game, 'kitchen:carrot_salad')
    stand(0.6)
    press('player:use', 1)
    game.tick(1)
    expect(player.biped!.action?.name).toBe('pickup')
    game.tick(20)
    expect(t.rotY).toBe(0.6)
  }, 60_000)

  it('F leaves alone what lies too far for the hand, over the far corner of the next cell', async () => {
    const { stand, drop, press, game, t, player } = await onLawn()
    stand(0)
    Object.assign(t, { x: t.x + 0.4, z: t.z + 0.4 })
    const e = drop(-1.4, -1.4)
    press('player:pickUp')
    game.tick(20)
    expect(game.entities.world.entities).toContain(e)
    expect(player.biped!.action ?? null).toBeNull()
  }, 60_000)

  it('what lies underfoot is picked up without turning', async () => {
    const { stand, drop, press, record, t } = await onLawn()
    stand(1)
    const e = drop(-0.3, -0.3)
    press('player:pickUp')
    const run = record(e)
    expect(run.began).toBeLessThanOrEqual(1)
    expect(run.went).toBeGreaterThan(run.began)
    expect(t.rotY).toBe(1)
  }, 60_000)

  it('is called off when a window opens meanwhile', async () => {
    const { stand, drop, press, game, player } = await onLawn()
    stand(0)
    const e = drop(0, -0.9)
    press('player:pickUp')
    game.tick(1)
    game.ui.open('items:pockets')
    game.tick(20)
    expect(game.entities.world.entities).toContain(e)
    expect(player.biped!.action ?? null).toBeNull()
  }, 60_000)
})
