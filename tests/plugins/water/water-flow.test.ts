import { describe, expect, it } from 'vitest'
import { WaterFlow, type WaterWorld } from '../../../src/plugins/water/flow'

function makeWorld(sizeX = 12, sizeZ = 12, sea = 4): WaterWorld & { grid: Map<string, string>; dig(x: number, y: number, z: number): void } {
  const grid = new Map<string, string>()
  const dug = new Set<string>()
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
    isDug: (x, y, z) => dug.has(k(x, y, z)),
    dig: (x, y, z) => {
      grid.set(k(x, y, z), 'core:air')
      dug.add(k(x, y, z))
    },
  }
}

describe('water flow solver (A3)', () => {
  it('floods a dug trench from the sea cell-by-cell within a few ticks', () => {
    const w = makeWorld()
    const flow = new WaterFlow(24)
    // Dig a 4-cell trench inland from the sea at y=3, z=5 (x = 2, 3, 4, 5)
    for (let x = 2; x <= 5; x++) {
      w.dig(x, 3, 5)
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
    w.dig(6, 3, 6)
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
      w.dig(x, 3, 5)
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

  const settle = (w: WaterWorld, flow: WaterFlow) => {
    for (let i = 0; i < 40; i++) flow.step(w, 'core:water', 'core:air', 8)
  }

  it('comes in at a corner too: the land is drawn open there', () => {
    const w = makeWorld()
    const flow = new WaterFlow(24)
    // the sea's corner reaches in to (2, 4); the pit touches it only by its own corner
    w.set(2, 3, 4, 'core:water')
    for (const [x, z] of [
      [3, 5],
      [4, 5],
      [5, 6],
    ] as const) {
      w.dig(x, 3, z)
      flow.notify(x, 3, z, w.sea, w.sizeX, w.sizeZ)
    }
    settle(w, flow)
    for (const [x, z] of [
      [3, 5],
      [4, 5],
      [5, 6],
    ] as const)
      expect(w.get(x, 3, z)).toBe('core:water')
  })

  it('never drains a pond that was always there, however small, when the ground beside it changes', () => {
    const w = makeWorld()
    const flow = new WaterFlow(24)
    for (const x of [6, 7]) for (const z of [6, 7]) w.set(x, 3, z, 'core:water')
    // a path laid on its bank
    w.set(5, 3, 6, 'core:path')
    flow.notify(5, 3, 6, w.sea, w.sizeX, w.sizeZ)
    // a hole dug by it takes its water, and keeps it
    w.dig(8, 3, 6)
    flow.notify(8, 3, 6, w.sea, w.sizeX, w.sizeZ)
    settle(w, flow)
    for (const x of [6, 7]) for (const z of [6, 7]) expect(w.get(x, 3, z)).toBe('core:water')
    expect(w.get(8, 3, 6)).toBe('core:water')
  })

  it('looking an island over, gives back a pond that ran dry and fills the pits open to water, not the others', () => {
    const w = makeWorld()
    const flow = new WaterFlow(24)
    // nobody dug these: they were a pond
    for (const x of [6, 7]) for (const z of [6, 7]) for (const y of [2, 3]) w.set(x, y, z, 'core:air')
    w.dig(2, 3, 2)
    w.dig(9, 3, 2)
    flow.survey(w)
    flow.step(w, 'core:water', 'core:air', Infinity)
    expect(flow.pending).toBe(0)
    for (const x of [6, 7]) for (const z of [6, 7]) for (const y of [2, 3]) expect(w.get(x, y, z)).toBe('core:water')
    expect(w.get(2, 3, 2)).toBe('core:water')
    expect(w.get(9, 3, 2)).toBe('core:air')
  })
})
