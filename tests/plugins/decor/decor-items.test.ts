/** Items of decor pieces as pieces come and go: the real decor plugin over a stub api. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EventBus } from '../../../src/engine/events/EventBus'
import { Hooks } from '../../../src/engine/events/Hooks'
import { Registry } from '../../../src/engine/registry/Registry'
import type { GameEvents, GameHooks } from '../../../src/engine/types'
import decor from '../../../src/plugins/decor'
import type { PluginApi } from '../../../src/sdk'

/** Answers anything with more of itself. */
const nothing: never = new Proxy(function () {}, {
  get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? () => [][Symbol.iterator]() : nothing),
  apply: () => nothing,
}) as never

// the glow of lamps is drawn on a canvas (stubbed globals are put back after each test: `unstubGlobals`)
beforeEach(() => void vi.stubGlobal('document', nothing))

function island() {
  const registries: Record<string, Registry<{ id: string }>> = {}
  const registry = (name: string) => (registries[name] ??= new Registry<{ id: string }>(name))
  const services: Record<string, unknown> = {}
  const own: Record<string, unknown> = {
    id: 'decor',
    config: { define: (schema: { parse(v: unknown): unknown }) => schema.parse({}) },
    createRegistry: registry,
    registry,
    findRegistry: registry,
    services: { provide: (n: string, v: unknown) => (services[n] = v), get: (n: string) => services[n], find: (n: string) => services[n] },
    events: new EventBus<GameEvents>(),
    hooks: new Hooks<GameHooks>(),
  }
  decor.setup!(new Proxy(own, { get: (o, k) => (k in o ? o[k as string] : nothing) }) as unknown as PluginApi)
  const pieces = registry('decor:pieces')
  const add = (id: string, owner: string) => pieces.register({ id, name: id, model: 'm', layer: 'floor', variants: [{ id: 'v', palette: {} }] } as never, owner)
  const of = (item: string) => (services['decor:pieces'] as { of(id: string): unknown }).of(item)
  return { pieces, add, of }
}

describe('items of decor pieces', () => {
  it('forgets the pieces a pack takes away without going through the rest for each of them', () => {
    const i = island()
    i.add('x:bench', 'base')
    for (let n = 0; n < 40; n++) i.add(`p:piece${n}`, 'pack')
    expect(i.of('p:piece7_v')).not.toBeNull()
    const all = vi.spyOn(i.pieces, 'all')
    i.pieces.removeOwner('pack')
    expect(all).not.toHaveBeenCalled()
    expect(i.of('p:piece7_v')).toBeNull()
    expect(i.of('x:bench_v')).not.toBeNull()
    // and one that comes back is known again
    i.add('p:piece7', 'pack')
    expect(i.of('p:piece7_v')).not.toBeNull()
  })
})
