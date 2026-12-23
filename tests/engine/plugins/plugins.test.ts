import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PluginManager, type PluginDefinition } from '../../../src/engine/plugins/PluginManager'

type Api = { id: string }

function setup() {
  const log: string[] = []
  const pm = new PluginManager<Api>((def) => ({ api: { id: def.id }, dispose: () => log.push(`dispose:${def.id}`) }))
  const def = (id: string, dependsOn: string[] = [], extra: Partial<PluginDefinition<Api>> = {}): PluginDefinition<Api> => ({
    id,
    dependsOn,
    setup: () => void log.push(`setup:${id}`),
    start: () => void log.push(`start:${id}`),
    ...extra,
  })
  return { pm, log, def }
}

describe('PluginManager', () => {
  // the manager says what it skips and what failed: quiet for each test, the console put back after it
  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('loads in dependency order, setup before start, content between', async () => {
    const { pm, log, def } = setup()
    pm.register(def('villagers', ['core', 'nature']))
    pm.register(def('nature', ['core']))
    pm.register(def('core'))
    await pm.loadAll(() => void log.push('content'))
    expect(log).toEqual(['setup:core', 'setup:nature', 'setup:villagers', 'content', 'start:core', 'start:nature', 'start:villagers'])
  })

  it('loads both plugins of an optional cycle and reports neither as skipped', async () => {
    const { pm, log, def } = setup()
    pm.register(def('economy', [], { optionalDependsOn: ['museum'] }))
    pm.register(def('museum', [], { optionalDependsOn: ['economy'] }))
    expect(pm.resolveOrder().sort()).toEqual(['economy', 'museum'])
    expect([...pm.states.values()].filter((s) => s.state === 'skipped')).toEqual([])
    await pm.loadAll()
    expect(log.filter((l) => l.startsWith('start:')).sort()).toEqual(['start:economy', 'start:museum'])
    expect([...pm.states.values()].map((s) => s.state)).toEqual(['loaded', 'loaded'])
  })

  it('lets a plugin wish for one that needs it: the needed one still goes first', async () => {
    const { pm, def } = setup()
    pm.register(def('collection', [], { optionalDependsOn: ['museum'] }))
    pm.register(def('museum', ['collection']))
    expect(pm.resolveOrder()).toEqual(['collection', 'museum'])
    expect([...pm.states.values()]).toEqual([])
  })

  it('skips plugins with missing deps, cycles or failing setup (and their dependents)', async () => {
    const { pm, def } = setup()
    pm.register(def('a', ['missing']))
    pm.register(def('x', ['y']))
    pm.register(def('y', ['x']))
    pm.register(
      def('broken', [], {
        setup: () => {
          throw new Error('nope')
        },
      }),
    )
    pm.register(def('needs_broken', ['broken']))
    pm.register(def('ok'))
    await pm.loadAll()
    expect(pm.loadedIds()).toEqual(['ok'])
    expect(pm.states.get('a')?.state).toBe('skipped')
    expect(pm.states.get('broken')?.state).toBe('failed')
    expect(pm.states.get('needs_broken')?.state).toBe('skipped')
  })

  it('an optional dependency that leads back round is no fault: both load, whatever needs them too', async () => {
    const { pm, def } = setup()
    const warned = vi.mocked(console.warn)
    pm.register(def('bottles', ['crafting']))
    pm.register(def('crafting', [], { optionalDependsOn: ['museum'] }))
    pm.register(def('museum', [], { optionalDependsOn: ['economy'] }))
    pm.register(def('economy', [], { optionalDependsOn: ['museum', 'tours'] }))
    pm.register(def('tours', ['museum']))
    await pm.loadAll()
    expect(pm.loadedIds().sort()).toEqual(['bottles', 'crafting', 'economy', 'museum', 'tours'])
    expect([...pm.states.values()].every((s) => s.state === 'loaded')).toBe(true)
    expect(warned).not.toHaveBeenCalled()
  })

  it('hot reload re-runs the plugin and its dependents only', async () => {
    const { pm, log, def } = setup()
    pm.register(def('core'))
    pm.register(def('nature', ['core']))
    pm.register(def('other'))
    await pm.loadAll()
    log.length = 0
    await pm.reload([def('nature', ['core'])])
    expect(log).toEqual(['dispose:nature', 'setup:nature', 'start:nature'])
    log.length = 0
    await pm.reload([def('core')])
    expect(log).toEqual(['dispose:nature', 'dispose:core', 'setup:core', 'setup:nature', 'start:core', 'start:nature'])
  })

  it('a plugin that only names another as optional stays when that one reloads; one built on it reloads too', async () => {
    const log: string[] = []
    // (an API whose `take` is what `services.find` is in the game: noted only while the plugin loads)
    type Taking = { take(from: string): void }
    const pm = new PluginManager<Taking>((def) => {
      const uses = new Set<string>()
      const scope = {
        api: { take: (from: string) => void (scope.loading && uses.add(from)) },
        uses,
        loading: false,
        dispose: () => void log.push(`dispose:${def.id}`),
      }
      return scope
    })
    let later!: Taking
    pm.register({ id: 'weather', setup: () => void log.push('setup:weather') })
    pm.register({ id: 'hud', optionalDependsOn: ['weather'], setup: (api) => void (later = api) })
    pm.register({ id: 'sky', optionalDependsOn: ['weather'], setup: (api) => api.take('weather') })
    pm.register({ id: 'stars', dependsOn: ['sky'], setup: () => {} })
    await pm.loadAll()
    later.take('weather') // asked as it runs: it gets the new one each time
    expect([...pm.withDependents(new Set(['weather']))].sort()).toEqual(['sky', 'stars', 'weather'])
    log.length = 0
    await pm.reload([{ id: 'weather', setup: () => void log.push('setup:weather') }])
    expect(log).toEqual(['dispose:stars', 'dispose:sky', 'dispose:weather', 'setup:weather'])
  })

  it('disposes scope and excludes plugin if start() throws', async () => {
    const { pm, log, def } = setup()
    pm.register(
      def('bad_start', [], {
        start: () => {
          throw new Error('startboom')
        },
      }),
    )
    pm.register(def('healthy'))
    await pm.loadAll()
    expect(log).toContain('dispose:bad_start')
    expect(pm.states.get('bad_start')?.state).toBe('failed')
    expect(pm.loadedIds()).toEqual(['healthy'])
  })
})
