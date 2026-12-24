import { describe, expect, it, vi } from 'vitest'
import { GameLoop } from '../../../src/engine/loop/GameLoop'
import { Scheduler } from '../../../src/engine/loop/Scheduler'

describe('GameLoop + Scheduler', () => {
  it('runs a fixed number of ticks and phases in order', () => {
    const s = new Scheduler()
    const calls: string[] = []
    s.add({ id: 'b', phase: 'update', after: ['a'], run: () => calls.push('update:b') }, 't')
    s.add({ id: 'a', phase: 'update', run: () => calls.push('update:a') }, 't')
    s.add({ id: 'i', phase: 'input', run: () => calls.push('input') }, 't')
    let renders = 0
    s.add({ id: 'r', phase: 'render', run: () => renders++ }, 't')
    const loop = new GameLoop(s, { tickRate: 20 })
    expect(loop.advance(0.1)).toBe(2)
    expect(calls).toEqual(['input', 'update:a', 'update:b', 'input', 'update:a', 'update:b'])
    expect(renders).toBe(1)
  })

  it('clamps long frames, honors pause and single steps', () => {
    const loop = new GameLoop(new Scheduler(), { tickRate: 10, maxFrameTime: 0.25 })
    expect(loop.advance(5)).toBe(2)
    loop.paused = true
    expect(loop.advance(1)).toBe(0)
    loop.stepOnce()
    expect(loop.advance(1)).toBe(1)
  })

  it('disables a throwing system instead of crashing', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const s = new Scheduler()
    let n = 0
    s.add(
      {
        id: 'bad',
        phase: 'update',
        run: () => {
          n++
          throw new Error('x')
        },
      },
      't',
    )
    const loop = new GameLoop(s, { tickRate: 10 })
    loop.advance(0.3)
    expect(n).toBe(1)
    expect(s.list()[0]!.enabled).toBe(false)
  })

  it('profiles systems per rendered frame, slowest first', () => {
    const s = new Scheduler()
    const busy = (ms: number) => {
      const until = performance.now() + ms
      while (performance.now() < until);
    }
    s.add({ id: 'slow', phase: 'render', run: () => busy(2) }, 't')
    s.add({ id: 'quick', phase: 'update', run: () => {} }, 't')
    s.add({ id: 'off', phase: 'render', run: () => busy(1) }, 't')
    s.setEnabled('off', false)
    const loop = new GameLoop(s, { tickRate: 10 })
    loop.advance(0.1)
    s.startProfile()
    loop.advance(0.1)
    loop.advance(0.1)
    const p = s.stopProfile()
    expect(p.frames).toBe(2)
    expect(p.systems[0]!.id).toBe('slow')
    expect(p.systems[0]!.msPerFrame).toBeGreaterThanOrEqual(1.9)
    expect(p.systems.some((x) => x.id === 'off')).toBe(false)
    // stopped: nothing is timed any more
    loop.advance(0.1)
    expect(s.stopProfile().frames).toBe(2)
  })

  it('clamps negative dt and reuses TickContext without per-frame allocation', () => {
    const scheduler = new Scheduler()
    const seen: object[] = []
    scheduler.add({ id: 'test:r', phase: 'render', run: (ctx) => void seen.push(ctx) }, 'test')
    const loop = new GameLoop(scheduler, { tickRate: 60 })
    expect(loop.advance(-0.5)).toBe(0)
    expect(loop.tick).toBe(0)
    loop.advance(0.02)
    expect(seen).toHaveLength(2)
    expect(seen[0]).toBe(seen[1])
  })

  it('buckets Scheduler systems safely when a system adds or removes entries during a phase', () => {
    const scheduler = new Scheduler()
    const order: string[] = []
    let offA = () => {}
    offA = scheduler.add(
      {
        id: 'test:a',
        phase: 'update',
        priority: 0,
        run: () => {
          order.push('a')
          offA()
          scheduler.add({ id: 'test:c', phase: 'update', priority: 2, run: () => void order.push('c') }, 'test')
        },
      },
      'test',
    )
    scheduler.add({ id: 'test:b', phase: 'update', priority: 1, run: () => void order.push('b') }, 'test')
    scheduler.run('update', { dt: 0.016, tick: 0, alpha: 1, time: 0 })
    expect(order).toEqual(['a', 'b'])
    scheduler.run('update', { dt: 0.016, tick: 1, alpha: 1, time: 0.016 })
    expect(order).toEqual(['a', 'b', 'b', 'c'])
  })
})
