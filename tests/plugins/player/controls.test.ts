/** The player of the real game, on a real island, under the player's own keys and pointer. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PlayerControl } from '../../../src/plugins/player'
import { realIsland } from '../../helpers/realIsland'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 12))
})
afterEach(() => void vi.useRealTimers())

describe('a walk the game began (to the stairs clicked on, by a scene)', () => {
  /** On the way to a cell some way off; `paces`: what the player goes at, tick by tick. */
  async function walking() {
    const island = await realIsland()
    const { game, player } = island
    const paces: string[] = []
    game.hooks.tap('movement:speed', (v, { entity, gait }) => (entity === player && paces.push(gait), v))
    const control = game.services.get('player:control' as never) as PlayerControl
    const t = player.transform!
    const cells = []
    for (let dx = -8; dx <= 8; dx++) for (let dz = -8; dz <= 8; dz++) cells.push({ x: Math.floor(t.x) + dx, z: Math.floor(t.z) + dz, d: Math.hypot(dx, dz) })
    const to = cells.sort((a, b) => b.d - a.d).find((c) => control.walkTo(c.x, c.z))!
    expect(to.d).toBeGreaterThan(5)
    game.tick(3)
    expect([control.walking, paces.at(-1)]).toEqual([true, 'walk'])
    paces.length = 0
    return { ...island, control, paces }
  }

  it('goes at its own pace, whatever is held, and leaves none of it behind when a key ends it', async () => {
    const { game, control, paces, press } = await walking()
    game.input.hold('player:run', true)
    game.tick(2)
    expect(new Set(paces)).toEqual(new Set(['walk']))
    press('player:left', 1)
    expect(control.walking).toBe(false)
    paces.length = 0
    press('player:right', 5)
    expect(new Set(paces)).toEqual(new Set(['run']))
  }, 60_000)

  it('is over once the player clicks elsewhere: that walk runs; a second finger gives the first one back, pace and all', async () => {
    const { game, control, paces, press, look } = await walking()
    look('top', 3, 3)
    game.input.hold('player:run', true)
    game.input.hold('player:click', true)
    for (const fn of (game.input as unknown as { gestureFns: Set<() => void> }).gestureFns) fn()
    game.input.hold('player:click', false)
    game.tick(1)
    expect([control.walking, paces.at(-1)]).toEqual([true, 'walk'])
    press('player:click')
    game.tick(1)
    expect([control.walking, paces.at(-1)]).toEqual([true, 'run'])
  }, 60_000)
})

describe('seen from the eyes', () => {
  it('the body turns with the look, standing and walking sideways; from above it faces where it goes', async () => {
    const { game, iso, player, look } = await realIsland()
    const t = player.transform!
    const off = () => {
      const f = iso.forwardXZ()
      return Math.abs(Math.atan2(Math.sin(t.rotY - Math.atan2(f.x, f.z)), Math.cos(t.rotY - Math.atan2(f.x, f.z))))
    }
    look('eye')
    iso.lookBy(100, 0)
    iso.update(1 / 60)
    game.tick(60)
    expect(off()).toBeLessThan(0.05)
    game.input.stick.x = 1
    game.tick(30)
    expect(off()).toBeLessThan(0.05)
    look('top')
    game.input.stick.x = 1
    game.tick(30)
    expect(off()).toBeGreaterThan(1)
  }, 60_000)
})

describe('the cell pointed at', () => {
  /** The cursor's own system, a frame at a time, and what it told of. */
  async function pointing() {
    const island = await realIsland()
    const { game, picks } = island
    const cursor = game.scheduler.list().find((s) => s.id === 'player:cursor')!
    const told: Array<{ x: number; y: number; z: number; block: string }> = []
    game.events.on('player:target', (at) => void told.push(at))
    const frame = () => {
      const before = picks.count
      cursor.run({ dt: 1 / 60 } as never)
      return picks.count - before
    }
    return { ...island, told, frame }
  }

  it('follows the eyes up and down, and is looked for only when something moved', async () => {
    const { game, iso, pick, look, told, frame } = await pointing()
    look('eye')
    const seen: Array<{ x: number; z: number }> = []
    for (const up of [-60, 35]) {
      iso.lookBy(0, up)
      iso.update(1 / 30)
      game.input.pointer.movedAt = performance.now()
      expect(frame()).toBe(1)
      const { x, z } = pick()!
      expect(told.at(-1)).toMatchObject({ x, z })
      seen.push({ x, z })
      expect(frame()).toBe(0)
    }
    expect(seen[0]).not.toEqual(seen[1])
    game.input.pointer.x += 1
    expect(frame()).toBe(1)
    game.events.emit('world:blockChanged', { x: 0, y: 0, z: 0, id: 'air', previous: 'air' } as never)
    expect(frame()).toBe(1)
  }, 60_000)

  it('costs nothing for all that stands on the island while the player stands still', async () => {
    const { game, player, look, told, frame } = await pointing()
    look()
    game.input.pointer.inside = false
    for (let i = 0; i < 60; i++) frame()
    let read = 0
    for (const e of game.entities.world.with('transform')) {
      if (e === player) continue
      const x = e.transform.x
      Object.defineProperty(e.transform, 'x', { get: () => (read++, x), configurable: true })
    }
    const before = told.length
    frame()
    expect([read, told.length]).toEqual([0, before])
  }, 60_000)

  it('is the top of the column, its water too: what the interactions there are asked about', async () => {
    const { game, player, look, told, frame } = await pointing()
    look()
    game.input.pointer.inside = false
    const { voxels } = game.world
    const water = []
    for (let x = 2; x < voxels.sizeX - 2 && !water.length; x++)
      for (let z = 2; z < voxels.sizeZ - 2; z++)
        if (voxels.surfaceY(x, z) !== game.world.surfaceY(x, z)) {
          water.push({ x, z })
          break
        }
    const [at] = water
    player.view!.position.set(at!.x + 0.5, voxels.surfaceY(at!.x, at!.z), at!.z - 0.5)
    player.transform!.rotY = 0
    frame()
    const y = voxels.surfaceY(at!.x, at!.z) - 1
    expect(told.at(-1)).toEqual({ x: at!.x, y, z: at!.z, block: voxels.getId(at!.x, y, at!.z) })
  }, 60_000)
})
