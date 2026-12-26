/** The rescue service: home from anywhere, out of the door from home, and one comes out of the house at its doorstep. */
import { expect, it, vi } from 'vitest'
import { doorstep, setupRescue } from '../../../src/plugins/house/rescue'
import type { PluginApi } from '../../../src/sdk'

const door = { x: 5, y: 8, z: 9, rotY: Math.PI }

function rescue(room: 'house:home' | null, home: { transform: { x: number; y: number; z: number } } | undefined, changing = false) {
  let entry: { when(): boolean; run(actor: object): void } | undefined
  const interiors = { changing, enter: vi.fn(), exit: vi.fn() }
  const api = { interiors, findRegistry: () => ({ register: (e: typeof entry) => (entry = e) }) } as unknown as PluginApi
  setupRescue(api, { size: 5, room: () => room as never, entrance: () => door, home: () => home as never })
  return { entry: entry!, interiors }
}
const home = { transform: { x: 40, y: 3, z: 50 } }
const actor = {}

it('brings one home, to come out before its door and not where one was lost', () => {
  const { entry, interiors } = rescue(null, home)
  expect(entry.when()).toBe(true)
  entry.run(actor)
  expect(interiors.enter).toHaveBeenCalledWith('house:home', actor, door, { x: 40, y: 3, z: 53, rotY: Math.PI })
})

it('leads one stuck in their own house out of it', () => {
  const { entry, interiors } = rescue('house:home', home)
  entry.run(actor)
  expect(interiors.exit).toHaveBeenCalledWith(actor)
  expect(interiors.enter).not.toHaveBeenCalled()
})

it('is not offered before there is a house, and waits while a door is being gone through', () => {
  expect(rescue(null, undefined).entry.when()).toBe(false)
  const { entry, interiors } = rescue(null, home, true)
  entry.run(actor)
  expect(interiors.enter).not.toHaveBeenCalled()
})

it('the doorstep is off the walls of the house', () => {
  expect(doorstep({ x: 0, y: 0, z: 0 }, 6).z).toBeGreaterThan(3)
})
