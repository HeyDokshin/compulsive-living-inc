import { expect, it, vi } from 'vitest'
import { ui } from '../../../src/sdk'
import { DockTools } from '../../../src/plugins/items/pockets'
import { createInventory } from '../../../src/plugins/items/inventory'
import { fakeGame, nothing } from '../../helpers/fakeApi'
import { mount } from '../../helpers/component'

function dock() {
  vi.stubGlobal('document', nothing)
  vi.spyOn(ui, 'useGlass').mockReturnValue(() => {})
  vi.spyOn(ui, 'useSlotDrag').mockReturnValue(() => undefined as never)
  const g = fakeGame()
  Object.assign(g.api.ui as object, { openId: { value: null }, itemIcon: () => '' })
  const inventory = createInventory(2, 2)
  const props = { api: g.api, service: { version: { value: 0 } }, owner: () => ({ inventory }) } as never
  return { inventory, render: () => mount(DockTools, props).render() }
}

// the dock hides without its bar, the pockets' button with it — the only way into the pockets on a phone
it('keeps the quick bar in the dock when everything was moved off it into the pockets', () => {
  const { inventory, render } = dock()
  expect(render()).toBeNull()
  inventory.slots[3] = { id: 'core:axe', count: 1 }
  expect(render()).not.toBeNull()
})
