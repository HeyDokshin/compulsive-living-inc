import { describe, expect, it } from 'vitest'
import { WaterFlow, type WaterWorld } from '../../../src/plugins/water/flow'

function makeWorld(sizeX = 12, sizeZ = 12, sea = 4): WaterWorld & { grid: Map<string, string> } {
  const grid = new Map<string, string>()
  const k = (x: number, y: number, z: number) => `${x},${y},${z}`
  // Fill ground up to y=3 (below sea=4) except x=0..1 which is ocean water
  for (let z = 0; z < sizeZ; z++) {
    for (let x = 0; x < sizeX; x++) {
      for (let y = 0; y < sea; y++) {
        grid.set(k(x, y, z), x <= 1 && y >= 1 ? 'core:water' : 'core:sand')
      }
    }
  }
  return {
    sizeX,
    sizeZ,
    sea,
    grid,
    get: (x, y, z) => grid.get(k(x, y, z)) ?? 'core:air',
    set: (x, y, z, b) => {
      grid.set(k(x, y, z), b)
      return true
    },
    isAir: (b) => b === 'core:air',
    isLiquid: (b) => b === 'core:water',
  }
}

describe('water flow solver (A3)', () => {
  it('floods a dug trench from the sea cell-by-cell within a few ticks', () => {
    const w = makeWorld()
    const flow = new WaterFlow(24)
    // Dig a 4-cell trench inland from the sea at y=3, z=5 (x = 2, 3, 4, 5)
    for (let x = 2; x <= 5; x++) {
      w.set(x, 3, 5, 'core:air')
      flow.notify(x, 3, 5, w.sea, w.sizeX, w.sizeZ)
    }

    // Step 2 cells per tick: takes 2–3 ticks to flood all 4 cells
    const c1 = flow.step(w, 'core:water', 'core:air', 2)
    expect(c1.length).toBeGreaterThan(0)
    expect(c1.every((c) => c.kind === 'fill')).toBe(true)

    for (let i = 0; i < 6; i++) flow.step(w, 'core:water', 'core:air', 2)
    for (let x = 2; x <= 5; x++) expect(w.get(x, 3, 5)).toBe('core:water')
  })

  it('does not flood a dry pit that is not connected to any water', () => {
    const w = makeWorld()
    const flow = new WaterFlow(24)
    w.set(6, 3, 6, 'core:air')
    flow.notify(6, 3, 6, w.sea, w.sizeX, w.sizeZ)
    const changes = flow.step(w, 'core:water', 'core:air', 8)
    expect(changes).toEqual([])
    expect(w.get(6, 3, 6)).toBe('core:air')
  })

  it('drains a small sealed puddle when its connection to the sea is filled back in', () => {
    const w = makeWorld()
    const flow = new WaterFlow(24)
    // Dig & flood x = 2..5
    for (let x = 2; x <= 5; x++) {
      w.set(x, 3, 5, 'core:air')
      flow.notify(x, 3, 5, w.sea, w.sizeX, w.sizeZ)
    }
    for (let i = 0; i < 8; i++) flow.step(w, 'core:water', 'core:air', 4)
    expect(w.get(5, 3, 5)).toBe('core:water')

    // Seal the entrance at x=2 with sand
    w.set(2, 3, 5, 'core:sand')
    flow.notify(2, 3, 5, w.sea, w.sizeX, w.sizeZ)
    for (let i = 0; i < 6; i++) flow.step(w, 'core:water', 'core:air', 4)

    // Sealed cells x=3..5 drained back to air, while ocean x=0..1 stays intact
    expect(w.get(3, 3, 5)).toBe('core:air')
    expect(w.get(4, 3, 5)).toBe('core:air')
    expect(w.get(5, 3, 5)).toBe('core:air')
    expect(w.get(1, 3, 5)).toBe('core:water')
  })
})
