/** The boards with a name over the doors: where they hang, and that they are gone in a room. */
import { expect, it } from 'vitest'
import type { PluginApi } from '../../src/sdk'
import { hangSigns } from '../../src/shared/signboard'

interface Hung {
  x: number
  y: number
  z: number
  size: number
}

function shop(rotY = 0, plot = 6) {
  const hung = new Set<Hung>()
  const heard: Array<() => void> = []
  const interiors = { current: null as string | null }
  const api = {
    interiors,
    events: { on: (_: string, fn: () => void) => void heard.push(fn) },
    onDispose: () => undefined,
    render: { views: { prop: () => { const p = { x: 0, y: 0, z: 0, size: 1, drop: () => void hung.delete(p) }; hung.add(p); return p } } }, // prettier-ignore
  } as unknown as PluginApi
  const building = { transform: { x: 10, y: 8, z: 20, rotY }, blocker: { w: plot, d: plot, h: 5 } }
  const hang = hangSigns(api, () => [building], { model: 'test:board', x: 1, y: 2, z: 3 }, { w: 6, d: 6 })
  hang()
  return { hung, hang, go: (room: string | null) => ((interiors.current = room), heard.forEach((fn) => fn())) }
}
const only = (s: Set<Hung>) => {
  expect(s.size).toBe(1)
  return [...s][0]!
}

it('hangs over the door, however the building stands', () => {
  expect(only(shop().hung)).toMatchObject({ x: 11, y: 10, z: 23, size: 1 })
  const side = only(shop(Math.PI / 2).hung)
  expect([side.x, side.z]).toEqual([expect.closeTo(13), expect.closeTo(19)])
})

it('is as much smaller as a building on too small a plot is drawn', () => {
  expect(only(shop(0, 3).hung)).toMatchObject({ x: 10.5, y: 9, z: 21.5, size: 0.5 })
})

it('is not seen in a room, and hangs once however often it is hung', () => {
  const s = shop()
  s.hang()
  only(s.hung)
  s.go('house:home')
  expect(s.hung.size).toBe(0)
  s.go(null)
  only(s.hung)
})
