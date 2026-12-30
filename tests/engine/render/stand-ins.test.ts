/** Drawn anew, a character is still seen while its new file is on its way. */
import { Group, Mesh } from 'three'
import { expect, it, vi } from 'vitest'
import { StandIns } from '../../../src/engine/render/StandIns'
import type { Entity } from '../../../src/engine/types'

function old() {
  const [scene, view, dispose] = [new Group(), new Group(), vi.fn()]
  view.userData.dispose = dispose
  scene.add(view)
  return { scene, view, dispose }
}

it('the old view goes where the new one is, till that has something to show', () => {
  const { scene, view, dispose } = old()
  const now = new Group()
  now.position.set(1, 2, 3)
  const e = { view: now } as unknown as Entity
  const stand = new StandIns({ has: () => true } as never)
  stand.keep(e, view)
  stand.advance()
  expect([view.parent === scene, view.visible, ...view.position.toArray()]).toEqual([true, true, 1, 2, 3])
  now.visible = false
  stand.advance()
  expect(view.visible).toBe(false)
  now.add(new Mesh())
  stand.advance()
  expect(view.parent).toBeNull()
  expect(dispose).toHaveBeenCalledOnce()
})

it('goes with whoever it is of, and with all of them', () => {
  const [gone, here] = [old(), old()]
  const e = { view: new Group() } as unknown as Entity
  const stand = new StandIns({ has: (x: unknown) => x === e } as never)
  stand.keep({} as Entity, gone.view)
  stand.keep(e, here.view)
  stand.advance()
  expect([gone.view.parent, here.view.parent === here.scene]).toEqual([null, true])
  stand.clear()
  expect(here.view.parent).toBeNull()
})
