/**
 * Drifts as a plugin: a layer of the ground that gathers leaves, drawn up against a rock once leaves lie, and not
 * looked at in a season with none on the ground.
 */
import { describe, expect, it } from 'vitest'
import drifts from '../../../src/plugins/drifts'
import { fakeGame, nothing } from '../../helpers/fakeApi'

type System = { id: string; run(ctx: { dt: number; time: number }): void }
type Layer = { map: { sizeX: number; data: Uint8Array }; litter?: boolean }

function withDrifts() {
  const g = fakeGame()
  const systems: System[] = []
  const layers = new Map<string, Layer>()
  let changed = 0
  let asked = 0
  Object.assign(g.api.config as object, { onChange: () => {} })
  Object.assign(g.api.world as object, {
    blockerAt: (x: number, z: number) => (asked++, x === 20 && z === 20 ? {} : undefined),
  })
  Object.assign(g.api, {
    placement: { sizeX: 64, sizeZ: 64 },
    systems: { add: (s: System) => void systems.push(s) },
    render: new Proxy(
      {
        ground: { layer: (id: string, l: Layer) => void layers.set(id, l), layerChanged: () => void changed++ },
        weather: { direction: [1, 0] },
      },
      { get: (o, k) => (k in o ? o[k as never] : nothing) },
    ),
  })
  g.load(drifts)
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += 0.5) systems.find((s) => s.id === 'drifts')!.run({ dt: 0.5, time: 0 })
  }
  return { ...g, layers, run, changed: () => changed, asked: () => asked }
}

describe('drifts plugin', () => {
  it('lays a layer that gathers leaves, piled against the rock once leaves lie', () => {
    const d = withDrifts()
    const layer = d.layers.get('drifts:leaves')!
    expect(layer.litter).toBe(true)
    d.events.emit('seasons:cover', { snow: 0, ice: 0, litter: 0.5 })
    d.run(1)
    expect(d.changed()).toBe(1)
    expect(layer.map.data[19 + 20 * layer.map.sizeX]).toBeGreaterThan(200)
    expect(layer.map.data[21 + 20 * layer.map.sizeX]).toBe(0)
  })

  it('does nothing in a season with no leaves on the ground', () => {
    const d = withDrifts()
    d.events.emit('seasons:cover', { snow: 0, ice: 0, litter: 0 })
    d.run(30)
    expect(d.asked()).toBe(0)
  })
})
