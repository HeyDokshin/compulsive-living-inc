/**
 * The shovel from the press to the save: the real `tools` and `landscaping` plugins over the real interaction
 * matrix and a small world of columns; what they draw and say is a stub that swallows everything.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { Registry } from '../../../src/engine/registry/Registry'
import { Hooks } from '../../../src/engine/events/Hooks'
import { EventBus } from '../../../src/engine/events/EventBus'
import { Interactions, type InteractionDef } from '../../../src/engine/interact/Interactions'
import type { ItemDef } from '../../../src/engine/items/defs'
import type { BlockDef, Entity, GameEvents, GameHooks } from '../../../src/engine/types'
import type { PluginApi } from '../../../src/sdk'
import tools, { type Holes } from '../../../src/plugins/tools'
import landscaping, { type GroundWork } from '../../../src/plugins/landscaping'

/** Answers anything with more of itself. */
const nothing: never = new Proxy(function () {}, {
  get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? () => [][Symbol.iterator]() : nothing),
  apply: () => nothing,
  construct: () => nothing,
  set: () => true,
}) as never

const N = 12
const GROUND = 4

function island() {
  const defs = new Registry<InteractionDef>('interactions')
  const items = new Registry<ItemDef>('items')
  const blocks = new Registry<BlockDef>('blocks')
  for (const [id, ...tags] of [['core:grass', 'core:ground'], ['core:dirt', 'core:ground'], ['core:water', 'core:liquid'], ['core:stone']])
    blocks.register({ id, color: '#888', tags } as unknown as BlockDef, 'x')
  items.register({ id: 'core:shovel', name: 'Лопата', stack: 1, tags: ['core:shovels', 'core:diggers'] } as ItemDef, 'x')
  const hooks = new Hooks<GameHooks>()
  const events = new EventBus<GameEvents>()
  const inter = new Interactions(defs, items, blocks, hooks, events)
  const grid = new Map<string, string>()
  const at = (x: number, y: number, z: number) => `${x},${y},${z}`
  const said: string[] = []
  const savers = new Map<string, { save(): unknown; load(d: never): void }>()
  const services = new Map<string, unknown>()
  const world = {
    AIR: 'air',
    sizeX: N,
    sizeZ: N,
    height: 10,
    tier: 2,
    ground: GROUND,
    topY: 8,
    getBlock: (x: number, y: number, z: number) => grid.get(at(x, y, z)) ?? 'air',
    setBlock: (x: number, y: number, z: number, id: string) => (id === 'air' ? grid.delete(at(x, y, z)) : !!grid.set(at(x, y, z), id)),
    isSolid: (x: number, y: number, z: number) => ![undefined, 'core:water'].includes(grid.get(at(x, y, z))),
    surfaceY: (x: number, z: number) => {
      let y = 9
      while (y >= 0 && !world.isSolid(x, y, z)) y--
      return y + 1
    },
    blockerAt: () => undefined,
  }
  const registries: Record<string, unknown> = { interactions: defs, items, blocks }
  const apiFor = (id: string) => {
    const own: Record<string, unknown> = {
      id,
      config: { define: (schema: { parse(v: unknown): unknown }) => schema.parse({}) },
      registry: (name: string) => registries[name] ?? { all: () => [], get: () => undefined, has: () => false, onChange: () => {} },
      findRegistry: (name: string) => registries[name],
      createRegistry: (name: string) => {
        const r = new Registry<{ id: string }>(name)
        registries[name] = r
        return r
      },
      services: {
        provide: (name: string, v: unknown) => services.set(name, v),
        get: (name: string) => services.get(name) ?? nothing,
        find: (name: string) => services.get(name),
      },
      save: { register: (s: never) => savers.set(id, s) },
      events,
      hooks,
      world,
      interiors: { current: null, outdoors: true },
      ui: new Proxy({}, { get: (_t, k) => (k === 'toast' ? (text: string) => said.push(text) : nothing) }),
    }
    return new Proxy(own, { get: (o, k) => (k in o ? o[k as string] : nothing) }) as unknown as PluginApi
  }
  for (const p of [tools, landscaping]) p.setup!(apiFor(p.id))

  const fresh = () => {
    grid.clear()
    for (let x = 0; x < N; x++)
      for (let z = 0; z < N; z++) {
        const top = x >= 8 ? GROUND + 2 : GROUND
        for (let y = 0; y <= top; y++) grid.set(at(x, y, z), y === top ? 'core:grass' : 'core:dirt')
        if (x === 0) {
          grid.delete(at(x, GROUND, z))
          grid.set(at(x, GROUND, z), 'core:water')
        }
      }
    events.emit('world:generated', {} as never)
  }
  fresh()
  /** The shovel used on a cell by one who stands right by it (on its level unless told). */
  const dig = (x: number, z: number, feet?: number) => {
    let y = 9
    while (y >= 0 && world.getBlock(x, y, z) === 'air') y--
    const actor = { player: {}, transform: { x: x - 0.5, y: feet ?? y + 1, z: z + 0.5, rotY: 0 } } as unknown as Entity
    return inter.perform({ actor, held: 'core:shovel', x, y, z, block: world.getBlock(x, y, z), entities: [] })?.id
  }
  const holes = () => services.get('tools:holes') as Holes
  /** The cell as an interaction is told of it, for one standing right by it. */
  const cell = (x: number, z: number) => {
    let y = 9
    while (y >= 0 && world.getBlock(x, y, z) === 'air') y--
    const actor = { player: {}, transform: { x: x - 0.5, y: y + 1, z: z + 0.5, rotY: 0 } } as unknown as Entity
    return { actor, held: 'mymod:hoe', x, y, z, block: world.getBlock(x, y, z), entities: [] } as never
  }
  const ground = () => services.get('landscaping:ground') as GroundWork
  return { world, hooks, grid, savers, fresh, dig, holes, said, cell, ground }
}

describe('the shovel', () => {
  let i: ReturnType<typeof island>
  beforeEach(() => void (i = island()))

  it('digs a hole: the block is gone, the hole known, one walks round it, and nothing beside it changes', () => {
    const before = new Map(i.grid)
    expect(i.dig(4, 4)).toBe('landscaping:hole')
    expect(i.world.getBlock(4, GROUND, 4)).toBe('air')
    expect(i.holes().at(4, 4)).toMatchObject({ y: GROUND, block: 'core:grass' })
    expect(i.hooks.run('movement:blocked', false, { x: 4, y: GROUND + 1, z: 4 })).toBe(true)
    expect(i.hooks.run('movement:blocked', false, { x: 5, y: GROUND + 1, z: 4 })).toBe(false)
    before.delete(`4,${GROUND},4`)
    expect(i.grid).toEqual(before)
  })

  it('digs a row of them, and fills one again as it was', () => {
    expect(i.dig(4, 4)).toBe('landscaping:hole')
    expect(i.dig(5, 4)).toBe('landscaping:hole')
    // the second time it is the hole that is meant: never two deep
    expect(i.dig(4, 4)).toBe('tools:fill_hole')
    expect(i.world.getBlock(4, GROUND, 4)).toBe('core:grass')
    expect(i.holes().at(4, 4)).toBeUndefined()
    expect(i.holes().at(5, 4)).toBeDefined()
  })

  it('leaves what it must not touch, and says why', () => {
    const before = new Map(i.grid)
    for (const [x, z, feet] of [
      [1, 4], // by the water
      [8, 4], // the edge of a terrace
      [9, 4, GROUND + 1], // up there, from below
      [0, 4], // the water itself
    ] as const)
      expect(i.dig(x, z, feet)).toBe('landscaping:shovel_refuse')
    expect(i.said).toHaveLength(4)
    expect(i.grid).toEqual(before)
  })

  it('digs no hole that touches water by a corner: the water would come in there', () => {
    i.grid.set(`1,${GROUND},4`, 'core:water')
    expect(i.dig(2, 5)).toBe('landscaping:shovel_refuse')
    expect(i.said).toEqual(['Здесь вода.'])
    expect(i.dig(3, 5)).toBe('landscaping:hole')
  })

  it('comes back from a save', () => {
    i.dig(4, 4)
    const blocks = new Map(i.grid)
    const saved = JSON.parse(JSON.stringify([...i.savers].map(([id, s]) => [id, s.save()]))) as Array<[string, never]>
    i.fresh()
    expect(i.holes().at(4, 4)).toBeUndefined()
    i.grid.clear()
    for (const [k, v] of blocks) i.grid.set(k, v)
    for (const [id, d] of saved) i.savers.get(id)!.load(d)
    expect(i.holes().at(4, 4)).toMatchObject({ y: GROUND, block: 'core:grass' })
    expect(i.hooks.run('movement:blocked', false, { x: 4, y: GROUND + 1, z: 4 })).toBe(true)
    expect(i.dig(4, 4)).toBe('tools:fill_hole')
    expect(i.world.getBlock(4, GROUND, 4)).toBe('core:grass')
  })

  it("another tool works the ground by the shovel's rules: what it would do, doing it, and why not", () => {
    const g = i.ground()
    expect(g.job(i.cell(4, 4), 'hole')).toEqual({ op: 'hole', step: 1 })
    expect(g.work(i.cell(4, 4), 'hole')).toBe(true)
    expect(i.holes().at(4, 4)).toMatchObject({ y: GROUND })
    // the hole is meant now, in whatever way the tool works
    expect(g.job(i.cell(4, 4), 'lower')).toEqual({ op: 'fill', step: 1 })
    expect(g.work(i.cell(4, 4), 'raise')).toBe(true)
    expect(i.holes().at(4, 4)).toBeUndefined()
    // a step of land on, and off again
    expect(g.job(i.cell(5, 6), 'raise')).toEqual({ op: 'raise', step: 2 })
    expect(g.work(i.cell(5, 6), 'raise')).toBe(true)
    expect(i.world.surfaceY(5, 6)).toBe(GROUND + 3)
    // by the water no hole, and in words why; nothing is done
    const before = new Map(i.grid)
    const refused = g.job(i.cell(1, 4), 'hole')
    expect(refused).toBe('water')
    expect(g.reason(refused as never)).toMatch(/вода/)
    expect(g.work(i.cell(1, 4), 'hole')).toBe(false)
    expect(i.grid).toEqual(before)
  })
})
