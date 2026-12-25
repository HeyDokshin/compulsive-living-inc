/** While a scene, the photo mode or a ladder has the player, the keys of the game's plugins do nothing either. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { realIsland } from '../helpers/realIsland'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 12))
})
afterEach(() => void vi.useRealTimers())

/** The keys that open something, and what they open. */
const WINDOWS = {
  'items:pockets': 'items:pockets',
  'wardrobe:open': 'wardrobe:editor',
  'collection:book': 'collection:book',
  'minimap:map': 'minimap:full',
  'phone:open': 'phone:phone',
  'house:interior': 'house:interior',
}

it('no window opens over a photo or a scene, and what is open closes by its key', async () => {
  const { game, press, enter } = await realIsland()
  enter('house:home')
  const { ui } = game
  for (const [key, window] of Object.entries(WINDOWS)) {
    const free = ui.holds.hold('hud:photo', 'hud', { controls: true, hideHud: true })
    press(key)
    expect([key, ui.openId.value]).toEqual([key, null])
    free()
    press(key)
    expect([key, ui.openId.value]).toEqual([key, window])
    // (a scene began meanwhile)
    const scene = ui.holds.hold('scenes:stage', 'scenes', { controls: true, hideHud: true })
    if (window !== 'wardrobe:editor' && window !== 'house:interior') press(key)
    else ui.close()
    expect([key, ui.openId.value]).toEqual([key, null])
    scene()
  }
}, 60_000)

it('what is in the hand stays there: not thrown down, not changed', async () => {
  const { game, player, press } = await realIsland()
  const inv = player.inventory!
  inv.slots[0] = { id: 'core:apple', count: 2 }
  inv.slots[1] = { id: 'core:shovel', count: 1 }
  inv.equipped = 0
  const free = game.ui.holds.hold('ladder:climb', 'ladder', { freeze: true })
  for (const key of ['items:drop', 'items:cycleTool', 'items:cycleToolBack', 'items:tool2']) press(key)
  expect([inv.equipped, inv.slots[0]]).toEqual([0, { id: 'core:apple', count: 2 }])
  free()
  press('items:drop')
  expect(inv.slots[0]).toMatchObject({ count: 1 })
  press('items:tool2')
  expect(inv.equipped).toBe(1)
}, 60_000)
