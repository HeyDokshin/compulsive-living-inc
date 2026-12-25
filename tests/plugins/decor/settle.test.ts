/** Furniture set down is seen landing, also the first of its kind, whose model has to load first. */
import { describe, expect, it, vi } from 'vitest'
import { SettleConfig, setupSettle } from '../../../src/plugins/decor/settle'
import type { Entity, PluginApi } from '../../../src/sdk'

function table() {
  let run: (c: { dt: number }) => void = () => {}
  const loads: Array<{ ids: readonly string[]; done: () => void }> = []
  const offset = vi.fn()
  const inventory = {
    equipped: null as number | null,
    slots: [
      { id: 'chair', count: 1 },
      { id: 'apple', count: 1 },
    ],
  }
  const api = {
    systems: { add: (s: { run: typeof run }) => void (run = s.run) },
    entities: { has: () => true, player: () => ({ inventory }) },
    render: {
      views: { offset },
      models: { preload: (ids: readonly string[]) => new Promise<void>((done) => loads.push({ ids, done })) },
    },
  }
  const settle = setupSettle(api as unknown as PluginApi, SettleConfig.parse({}), (id) => (id === 'chair' ? 'decor:chair' : undefined))
  const chair = { model: { ref: 'decor:chair' } } as unknown as Entity
  /** How high it is drawn now, null once it stands. */
  const high = () => (offset.mock.lastCall![1] === null ? null : (offset.mock.lastCall![2] as number))
  return { settle, chair, high, loads, inventory, frame: (dt = 1 / 60) => run({ dt }) }
}

describe('furniture set down', () => {
  it('waits in the air until it can be seen, then lands', async () => {
    const t = table()
    t.settle.down(t.chair)
    const up = t.high()!
    expect(up).toBeGreaterThan(0.2)
    for (let i = 0; i < 30; i++) t.frame()
    expect(t.high()).toBe(up)
    t.loads[0]!.done()
    await Promise.resolve()
    await Promise.resolve()
    t.frame()
    expect(t.high()!).toBeLessThan(up)
    expect(t.high()!).toBeGreaterThan(0)
    for (let i = 0; i < 120; i++) t.frame()
    expect(t.high()).toBeNull()
  })
  it('does not skip its fall over one long frame', async () => {
    const t = table()
    t.settle.down(t.chair)
    t.loads[0]!.done()
    await Promise.resolve()
    await Promise.resolve()
    t.frame(0.5)
    expect(t.high()!).toBeGreaterThan(0.1)
  })
  it('loads what is carried on the way, once', () => {
    const t = table()
    t.inventory.equipped = 0
    t.frame()
    t.frame()
    expect(t.loads.map((l) => l.ids)).toEqual([['decor:chair']])
    t.inventory.equipped = 1
    t.frame()
    expect(t.loads).toHaveLength(1)
  })
})
