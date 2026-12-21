/**
 * Flora as a plugin: grass and flowers grow on the soil the island makes for them, are kept by the save
 * (so dug ones stay gone), and digging or building on a column takes the plants there.
 */
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import flora from '../../../src/plugins/flora'
import { fakeGame, nothing } from '../../helpers/fakeApi'

type Saver = { version: number; save(): unknown; load(d: unknown): void }
type Plant = { x: number; y: number; z: number; rot: number; scale: number; color: number }
type Step = { run(ctx: unknown): void }

const plant = (x: number, z: number): Plant => ({ x, y: 5, z, rot: 0, scale: 1, color: 0 })

function withFlora() {
  const g = fakeGame()
  const savers: Saver[] = []
  const commands: Record<string, () => string> = {}
  const world = g.api.entities as { world: object }
  const all = (world.world as { with(...k: string[]): Iterable<unknown> }).with
  Object.assign(world.world, {
    // a query flora follows: rocks and buildings coming and going
    with: (...keys: string[]) => Object.assign(all(...keys), { onEntityAdded: { subscribe: () => () => {} }, onEntityRemoved: { subscribe: () => () => {} } }),
  })
  Object.assign(g.api.world as object, { blockerAt: () => false, regenerateSoon: () => {} })
  Object.assign(g.api.config as object, { onChange: () => {} })
  Object.assign(g.api, {
    save: { hasData: false, register: (s: Saver) => void savers.push(s) },
    systems: { add: () => {} },
    commands: { register: (c: { name: string; run(): string }) => void (commands[c.name] = c.run) },
    render: new Proxy({ three: THREE, add: <T>(o: T) => o, stylize: <T>(m: T) => m }, { get: (o, k) => (k in o ? o[k as never] : nothing) }),
  })
  g.registry('blocks').register({ id: 'core:grass', tags: ['core:flora_soil'] } as never, 'test')
  g.registry('blocks').register({ id: 'core:sand' } as never, 'test')
  g.load(flora)
  const count = () => commands['flora']!()
  return { ...g, savers, count }
}

describe('flora plugin', () => {
  it('grows on the soil, not on sand nor under water', () => {
    const g = withFlora()
    const size = 32
    const n = size * size
    const surface = Array.from({ length: n }, (_, i) => (i % size < size / 2 ? 'core:grass' : 'core:sand'))
    const heightMap = new Float32Array(n).fill(5)
    const waterMap = new Float32Array(n).map((_, i) => (Math.floor(i / size) < size / 2 ? 0 : 9)) // the far half is under water
    let seed = 1
    const step = g.registry('worldgen').get('flora:scatter') as unknown as Step
    step.run({
      sizeX: size,
      sizeZ: size,
      index: (x: number, z: number) => x + z * size,
      surface,
      heightMap,
      waterMap,
      rng: () => () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 0.01, // every chance comes up
      noise: () => () => 1,
    })
    const data = g.savers[0]!.save() as { flowers: Plant[] }
    expect(data.flowers.length).toBeGreaterThan(0)
    for (const p of data.flowers) {
      expect(Math.floor(p.x)).toBeLessThan(size / 2) // on the grass
      expect(Math.floor(p.z)).toBeLessThan(size / 2) // above the water
    }
  })

  it('a dug column loses its plants, and the save keeps them gone', () => {
    const g = withFlora()
    g.savers[0]!.load({ tufts: [plant(3.4, 4.6)], flowers: [plant(3.5, 4.5), plant(8.5, 9.5)] })
    expect(g.count()).toBe('tufts 1, flowers 2')
    g.events.emit('world:blockChanged', { x: 3, y: 4, z: 4 } as never)
    expect(g.count()).toBe('tufts 0, flowers 1')

    const saved = JSON.parse(JSON.stringify(g.savers[0]!.save()))
    const again = withFlora()
    again.savers[0]!.load(saved)
    expect(again.count()).toBe('tufts 0, flowers 1')
    expect((again.savers[0]!.save() as { flowers: Plant[] }).flowers).toEqual([plant(8.5, 9.5)])
  })
})
