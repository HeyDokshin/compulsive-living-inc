import { describe, expect, it } from 'vitest'
import { pluginSources } from './sources'

/**
 * The plugin graph is declared by hand (`dependsOn`, `optionalDependsOn`) and used by the loader for
 * the order and for hot reload. These checks keep the declarations true to the code:
 * a plugin that uses another plugin's service says so.
 */
interface PluginFacts {
  hard: string[]
  optional: string[]
  provides: string[]
  /** Services asked for with `services.get`. */
  gets: Set<string>
  /** Services looked for with `services.find` (their provider may be missing). */
  finds: Set<string>
  /** Plugins whose registries it takes with `api.registry('plugin:…')` (they must be there). */
  registries: Set<string>
}

const names = (text: string, re: RegExp): string[] => [...text.matchAll(re)].map((m) => m[1]!)

function list(text: string, key: RegExp): string[] {
  const m = text.match(key)
  return m ? names(m[1]!, /'([^']+)'/g) : []
}

function facts(): Map<string, PluginFacts> {
  const out = new Map<string, PluginFacts>()
  for (const [id, text] of pluginSources()) {
    out.set(id, {
      hard: list(text, /\n\s*dependsOn:\s*\[([^\]]*)\]/),
      optional: list(text, /\n\s*optionalDependsOn:\s*\[([^\]]*)\]/),
      provides: names(text, /services\.provide\(\s*'([^']+)'/g),
      gets: new Set(names(text, /services\s*\.get\(\s*'([^']+)'/g)),
      finds: new Set(names(text, /services\s*\.find\(\s*'([^']+)'/g)),
      registries: new Set(names(text, /\.registry\(\s*'([a-z_]+):[^']+'/g)),
    })
  }
  return out
}

/** Everything reachable from a plugin along the chosen kind of dependency. */
function reach(all: Map<string, PluginFacts>, id: string, edges: (f: PluginFacts) => string[], seen = new Set<string>()): Set<string> {
  for (const dep of edges(all.get(id) ?? { hard: [], optional: [], provides: [], gets: new Set(), finds: new Set(), registries: new Set() })) {
    if (seen.has(dep)) continue
    seen.add(dep)
    reach(all, dep, edges, seen)
  }
  return seen
}

describe('plugin graph', () => {
  const all = facts()
  const providerOf = new Map<string, string>()
  for (const [id, f] of all) for (const s of f.provides) providerOf.set(s, id)

  it('finds the plugins and their services', () => {
    expect(all.size).toBeGreaterThan(40)
    expect(providerOf.get('items:inventory')).toBe('items')
  })

  it('declares only plugins that exist', () => {
    const unknown: string[] = []
    for (const [id, f] of all) for (const dep of [...f.hard, ...f.optional]) if (!all.has(dep)) unknown.push(`${id} → ${dep}`)
    expect(unknown).toEqual([])
  })

  it('has no cycles among hard dependencies', () => {
    const cycles: string[] = []
    for (const id of all.keys()) if (reach(all, id, (f) => f.hard).has(id)) cycles.push(id)
    expect(cycles).toEqual([])
  })

  it('declares the provider of every service a plugin uses', () => {
    const missing: string[] = []
    for (const [id, f] of all) {
      const declared = reach(all, id, (x) => [...x.hard, ...x.optional])
      for (const service of new Set([...f.gets, ...f.finds])) {
        const owner = providerOf.get(service)
        if (!owner || owner === id || declared.has(owner)) continue
        missing.push(`${id} uses "${service}": add '${owner}' to its dependsOn or optionalDependsOn`)
      }
    }
    expect(missing).toEqual([])
  })

  it('takes a registry only from a plugin it depends on hard (one that may be missing is looked for with findRegistry)', () => {
    const missing: string[] = []
    for (const [id, f] of all) {
      const hard = reach(all, id, (x) => x.hard)
      for (const owner of f.registries) {
        if (!all.has(owner) || owner === id || hard.has(owner)) continue
        missing.push(`${id} takes a registry of "${owner}": add it to dependsOn, or use api.findRegistry`)
      }
    }
    expect(missing).toEqual([])
  })

  it('gets a service only from a plugin it depends on hard (one that may be missing is looked for with find)', () => {
    const missing: string[] = []
    for (const [id, f] of all) {
      const hard = reach(all, id, (x) => x.hard)
      for (const service of f.gets) {
        const owner = providerOf.get(service)
        if (!owner || owner === id || hard.has(owner)) continue
        missing.push(`${id} gets "${service}": add '${owner}' to its dependsOn, or use services.find`)
      }
    }
    expect(missing).toEqual([])
  })
})
