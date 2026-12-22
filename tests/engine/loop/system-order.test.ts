/** Systems of a phase run in the order they name: `after`, `before`; otherwise as they were added. */
import { expect, it, vi } from 'vitest'
import { GameLoop } from '../../../src/engine/loop/GameLoop'
import { Scheduler, type SystemDef } from '../../../src/engine/loop/Scheduler'

const ctx = { dt: 0, tick: 0, alpha: 0, time: 0 }

function scheduler() {
  const s = new Scheduler()
  const ran: string[] = []
  const add = (id: string, more: Partial<SystemDef> = {}) => s.add({ id, phase: 'render', run: () => void ran.push(id), ...more }, 't')
  const order = () => {
    ran.length = 0
    s.run('render', ctx)
    return ran.join(' ')
  }
  return { s, add, order }
}

it('runs systems as they were added, and one that names another after or before it', () => {
  const { add, order } = scheduler()
  add('held', { after: ['pose'] })
  add('rocks')
  add('pose')
  add('water', { after: ['rocks'], before: ['held'] })
  add('door', { before: ['rocks'] })
  expect(order()).toBe('pose door rocks water held')
})

it('a name that is not there asks for nothing, until it comes; taking it away lets the rest go as added', () => {
  const { add, order } = scheduler()
  add('bubbles', { after: ['gesture'] })
  add('walk')
  expect(order()).toBe('bubbles walk')
  const gone = add('gesture')
  expect(order()).toBe('walk gesture bubbles')
  gone()
  expect(order()).toBe('bubbles walk')
})

it("the engine's own stand round everybody else's, whatever those name", () => {
  const { add, order } = scheduler()
  add('draw', { priority: 1000 })
  add('snapshot', { priority: -1000 })
  add('b', { after: ['a'] })
  add('a')
  expect(order()).toBe('snapshot a b draw')
})

it('refuses an order that is a circle, and an order against a system of another phase; nothing is left behind', () => {
  const { s, add, order } = scheduler()
  add('a', { after: ['b'] })
  expect(() => add('b', { after: ['a'] })).toThrow(/circle/)
  s.add({ id: 'tick', phase: 'update', run: () => {} }, 't')
  expect(() => add('c', { after: ['tick'] })).toThrow(/another phase/)
  expect(order()).toBe('a')
  expect(s.list().map((x) => x.id)).toEqual(['tick', 'a'])
})

it('a drawn frame runs `frame`, then `render`, once, after the ticks', () => {
  const s = new Scheduler()
  const ran: string[] = []
  for (const phase of ['render', 'frame', 'update'] as const) s.add({ id: phase, phase, run: () => void ran.push(phase) }, 't')
  const loop = new GameLoop(s, { tickRate: 20 })
  loop.advance(0.1)
  expect(ran).toEqual(['update', 'update', 'frame', 'render'])
  const seen = vi.fn()
  s.add({ id: 'late', phase: 'frame', run: (c) => seen(c.alpha, c.dt) }, 't')
  loop.advance(0.025)
  expect(seen).toHaveBeenCalledWith(0.5, 0.025)
})
