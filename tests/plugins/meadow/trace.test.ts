import { describe, expect, it } from 'vitest'
import { TraceField } from '../../../src/plugins/meadow/trace'

/** The amount pressed into the cell under a point (0 … 1). */
const at = (f: TraceField, x: number, z: number) => f.amountAt(x, z)

describe('grass trace', () => {
  it('two walkers leave their own traces, each lying away from its walker', () => {
    const f = new TraceField(32, 0.25)
    f.follow(0, 0)
    f.stamp(-2, 0, 0.6, 1)
    f.stamp(2, 0, 0.6, 1)
    expect(at(f, -2, 0)).toBeGreaterThan(0.9)
    expect(at(f, 2, 0)).toBeGreaterThan(0.9)
    // between them the grass stands
    expect(at(f, 0, 0)).toBe(0)
    // east of the west walker the grass lies east, west of the east walker it lies west
    expect(f.dirAt(-1.6, 0)[0]).toBeGreaterThan(0.5)
    expect(f.dirAt(1.6, 0)[0]).toBeLessThan(-0.5)
  })

  it('stands back up smoothly once the walker has gone', () => {
    const f = new TraceField(32, 0.25)
    f.follow(0, 0)
    f.stamp(0, 0, 0.6, 1)
    const first = at(f, 0, 0)
    f.decay(1, 2)
    const later = at(f, 0, 0)
    expect(later).toBeLessThan(first)
    expect(later).toBeGreaterThan(0.5)
    for (let i = 0; i < 40; i++) f.decay(1, 2)
    expect(at(f, 0, 0)).toBe(0)
    expect(f.active).toBe(false)
  })

  it('a second step does not press deeper than one', () => {
    const f = new TraceField(32, 0.25)
    f.follow(0, 0)
    f.stamp(0, 0, 0.6, 1)
    const first = at(f, 0, 0)
    expect(first).toBeGreaterThan(0.9)
    f.stamp(0, 0, 0.6, 1)
    expect(at(f, 0, 0)).toBe(first)
    // nor does a lighter one lift what lies
    f.stamp(0, 0, 0.6, 0.3)
    expect(at(f, 0, 0)).toBe(first)
  })

  it('keeps a trace where it is in the world when the window moves along', () => {
    const f = new TraceField(32, 0.25)
    f.follow(0, 0)
    f.stamp(1, 1, 0.6, 1)
    const before = at(f, 1, 1)
    f.follow(1.5, -0.75)
    expect(at(f, 1, 1)).toBeCloseTo(before, 5)
    // what left the window is gone, what came in is clean
    f.follow(100, 100)
    expect(f.active).toBe(false)
    expect(at(f, 100, 100)).toBe(0)
  })

  it('packs amounts and directions into the picture the grass reads', () => {
    const f = new TraceField(8, 0.5)
    f.follow(0, 0)
    expect(f.pack()).toBe(false)
    f.stamp(0.25, 0.25, 0.4, 1)
    expect(f.pack()).toBe(true)
    const max = Math.max(...Array.from({ length: 64 }, (_, i) => f.data[i * 4 + 2]!))
    expect(max).toBeGreaterThan(200)
    // nothing changed: nothing to send again
    expect(f.pack()).toBe(false)
  })
})
