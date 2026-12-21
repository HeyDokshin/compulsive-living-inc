/** Furniture that belongs to the island (hook `decor:fixed`): the real decor and quests plugins over a stub api. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { EventBus } from '../../../src/engine/events/EventBus'
import { Hooks } from '../../../src/engine/events/Hooks'
import type { InteractionDef } from '../../../src/engine/interact/Interactions'
import { Registry } from '../../../src/engine/registry/Registry'
import type { Entity, GameEvents, GameHooks } from '../../../src/engine/types'
import decor from '../../../src/plugins/decor'
import quests from '../../../src/plugins/quests'
import type { PluginApi } from '../../../src/sdk'

/** Answers anything with more of itself. */
const nothing: never = new Proxy(function () {}, {
  get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? () => [][Symbol.iterator]() : nothing),
  apply: () => nothing,
}) as never

// the glow of lamps is drawn on a canvas
beforeAll(() => void vi.stubGlobal('document', nothing))
afterAll(() => void vi.unstubAllGlobals())

function island() {
  const hooks = new Hooks<GameHooks>()
  const events = new EventBus<GameEvents>()
  const registries: Record<string, Registry<{ id: string }>> = {}
  const registry = (name: string) => (registries[name] ??= new Registry<{ id: string }>(name))
  const entities = new Set<Entity>()
  const services: Record<string, unknown> = { 'items:inventory': { add: () => 0 } }
  const commands: Record<string, { run(args: string[]): string }> = {}
  const own = (id: string): Record<string, unknown> => ({
    id,
    config: { define: (schema: { parse(v: unknown): unknown }) => schema.parse({}) },
    createRegistry: registry,
    registry,
    entities: {
      world: {
        with: (...keys: string[]) => ({ [Symbol.iterator]: () => [...entities].filter((e) => keys.every((k) => k in e))[Symbol.iterator]() }),
      },
      spawn: (e: Entity) => (entities.add(e), e),
      despawn: (e: Entity) => entities.delete(e),
    },
    services: { provide: (n: string, v: unknown) => (services[n] = v), get: (n: string) => services[n], has: (n: string) => n in services },
    commands: { register: (c: { name: string; run(args: string[]): string }) => (commands[c.name] = c) },
    interiors: { current: null, roomAt: () => null },
    world: { sizeX: 0, sizeZ: 0 },
    events,
    hooks,
  })
  for (const p of [decor, quests]) p.setup!(new Proxy(own(p.id), { get: (o, k) => (k in o ? o[k as string] : nothing) }) as unknown as PluginApi)
  registry('decor:pieces').register({ id: 'x:bench', name: 'b', model: 'm', layer: 'floor', push: true, variants: [{ id: 'v', palette: {} }] } as never, 'x')
  hooks.tap('decor:fixed', (is, { entity }) => is || !!entity.projectProp)
  const bench = (x: number, more = {}) => {
    const e = { decor: { piece: 'x:bench', variant: 'v' }, transform: { x: x + 0.5, y: 5, z: 0.5, rotY: 0 }, ...more } as Entity
    entities.add(e)
    return e
  }
  const offered = (id: string, e: Entity) => {
    const def = registry('interactions').get(id) as unknown as InteractionDef
    const ctx = { x: Math.floor(e.transform!.x), y: 4, z: 0, entities: [e], target: e, held: null, block: 'a', actor: {} as Entity }
    return def.when?.(ctx) ?? true
  }
  return { entities, services, commands, bench, offered }
}

const OURS = { projectProp: { project: 'p', part: 'bench' } }

describe("the island's own furniture", () => {
  it('offers neither to be taken nor to be turned, and is not pushed', () => {
    const i = island()
    const [theirs, mine] = [i.bench(1, OURS), i.bench(3)]
    const pieces = i.services['decor:pieces'] as { take(a: Entity, e: Entity): boolean; pushable(x: number, z: number): Entity | null }
    for (const id of ['decor:take', 'decor:rotate']) {
      expect(i.offered(id, theirs), id).toBe(false)
      expect(i.offered(id, mine), id).toBe(true)
    }
    expect(pieces.pushable(1, 0)).toBeNull()
    expect(pieces.pushable(3, 0)).toBe(mine)
    expect(pieces.take({} as Entity, theirs)).toBe(false)
    expect(i.entities.has(theirs)).toBe(true)
  })
  it("does not count towards the island's rating", () => {
    const i = island()
    const rating = () => i.commands.quests!.run(['rating'])
    const before = rating()
    for (let x = 0; x < 20; x++) i.bench(x, OURS)
    expect(rating()).toBe(before)
    for (let x = 0; x < 20; x++) i.bench(x)
    expect(rating()).not.toBe(before)
  })
})
