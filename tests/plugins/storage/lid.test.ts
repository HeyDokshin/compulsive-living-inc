/** A chest's lid is up while its window is open; shut, the chest is drawn whole again. */
import { expect, it } from 'vitest'
import type { Entity } from '../../../src/engine/types'
import { setupLid } from '../../../src/plugins/storage/lid'

it('goes up with the window and lies down after it, never into the chest', () => {
  const chest = { model: { ref: 'a:chest' } } as Entity
  const plain = { model: { ref: 'a:basket' } } as Entity
  const open = { value: null as Entity | null }
  const seen: Array<number | null> = []
  let run = (_: { dt: number }) => {}
  setupLid(
    {
      registry: () => ({ get: (id: string) => (id === 'a:chest' ? { cut: { lid: { open: [-1.8, 0, 0] } } } : {}) }),
      entities: { has: () => true },
      systems: { add: (s: { run: typeof run }) => void (run = s.run) },
      render: { views: { turn: (_e: Entity, part: string | null, x = 0) => void seen.push(part === null ? null : x) } },
    } as never,
    { lidBeats: 1.3, lidRings: 0.3 },
    open as never,
  )
  const wait = (seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) run({ dt: 1 / 60 })
  }
  open.value = plain
  wait(1)
  expect(seen).toEqual([])
  open.value = chest
  wait(3)
  expect(seen.at(-1)).toBeCloseTo(-1.8)
  open.value = null
  wait(3)
  expect(seen.at(-1)).toBeNull()
  expect(Math.max(...seen.map((x) => x ?? 0))).toBeLessThanOrEqual(0)
})
