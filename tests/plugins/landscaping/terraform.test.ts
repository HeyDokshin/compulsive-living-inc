import { describe, expect, it } from 'vitest'
import { isJob, shovelJob, type ShovelMode, type Spot, type TerraformLimits } from '../../../src/plugins/landscaping/terraform'

// an island: ground at 8, raised land two blocks a step, at most two steps up
const lim: TerraformLimits = { maxUp: 4, maxDown: 1, maxHeight: 12, minHeight: 7, tier: 2 }
const spot = (s: Partial<Spot> = {}): Spot => ({
  stand: 8,
  original: 8,
  feet: 8,
  ground: 'soil',
  thing: false,
  self: false,
  hole: false,
  level: true,
  holeBy: 0,
  waterBy: 0,
  ...s,
})
const all: ShovelMode[] = ['hole', 'raise', 'lower']

describe('the big shovel', () => {
  it('digs a hole in the ground one stands on', () => {
    expect(shovelJob('hole', spot(), lim)).toEqual({ op: 'hole', step: 1 })
    expect(shovelJob('hole', spot({ stand: 10 }), lim)).toBe('uneven')
    expect(shovelJob('hole', spot({ level: false }), lim)).toBe('edge')
  })
  it('fills a hole whatever the mode', () => {
    for (const m of all) expect(shovelJob(m, spot({ hole: true, stand: 7, ground: 'hard' }), lim)).toEqual({ op: 'fill', step: 1 })
    expect(shovelJob('hole', spot({ hole: true, thing: true }), lim)).toBe('thing')
  })
  it('puts a step of land on, up to the top level', () => {
    expect(shovelJob('raise', spot(), lim)).toEqual({ op: 'raise', step: 2 })
    expect(shovelJob('raise', spot({ stand: 10, feet: 10 }), lim)).toEqual({ op: 'raise', step: 2 })
    expect(shovelJob('raise', spot({ stand: 12, feet: 12 }), lim)).toBe('high')
    expect(shovelJob('raise', spot({ stand: 10 }), lim)).toBe('reach') // higher than oneself
    expect(shovelJob('raise', spot({ stand: 9, feet: 10 }), lim)).toEqual({ op: 'raise', step: 1 }) // an odd block: up to one's level
  })
  it('takes a step of land off, down to the ground', () => {
    expect(shovelJob('lower', spot({ stand: 10, original: 10 }), lim)).toEqual({ op: 'lower', step: 2 }) // a natural ledge
    expect(shovelJob('lower', spot({ stand: 10, original: 10, feet: 10 }), lim)).toEqual({ op: 'lower', step: 2 }) // before one's feet
    expect(shovelJob('lower', spot({ stand: 9 }), lim)).toEqual({ op: 'lower', step: 1 })
    expect(shovelJob('lower', spot(), lim)).toBe('low')
  })
  it('keeps old islands to their single blocks', () => {
    const old = { ...lim, tier: 1 }
    expect(shovelJob('raise', spot(), old)).toEqual({ op: 'raise', step: 1 })
    expect(shovelJob('lower', spot({ stand: 9, original: 9 }), old)).toEqual({ op: 'lower', step: 1 })
  })
  it('leaves things, people, paths and rock alone', () => {
    for (const m of all) {
      expect(shovelJob(m, spot({ thing: true }), lim)).toBe('thing')
      expect(shovelJob(m, spot({ self: true }), lim)).toBe('self')
      for (const ground of ['path', 'water', 'hard'] as const) expect(shovelJob(m, spot({ ground }), lim)).toBe(ground)
    }
  })
  it('lets no water out, and opens no hole from the side', () => {
    expect(shovelJob('lower', spot({ stand: 10, waterBy: 10 }), lim)).toBe('water')
    expect(shovelJob('lower', spot({ stand: 10, waterBy: 8 }), lim)).toEqual({ op: 'lower', step: 2 })
    expect(shovelJob('lower', spot({ stand: 10, holeBy: 10 }), lim)).toBe('hole')
    expect(shovelJob('hole', spot({ waterBy: 8 }), lim)).toBe('water')
  })
  it('can always take off what it put on: one is never locked in', () => {
    let raised = 0
    for (const feet of [8, 10, 12]) {
      const up = shovelJob('raise', spot({ stand: feet, feet }), lim)
      if (!isJob(up)) continue
      raised++
      expect(shovelJob('lower', spot({ stand: feet + up.step, feet }), lim)).toEqual({ op: 'lower', step: up.step })
    }
    // (somewhere the ground could be raised at all)
    expect(raised).toBeGreaterThan(0)
  })
})
