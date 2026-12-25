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
