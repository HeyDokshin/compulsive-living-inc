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
  /** Services checked with `services.has`. */
  has: Set<string>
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
      gets: new Set(names(text, /services\.get\(\s*'([^']+)'/g)),
      has: new Set(names(text, /services\.has\(\s*'([^']+)'/g)),
    })
  }
  return out
}

/** Everything reachable from a plugin along the chosen kind of dependency. */
function reach(all: Map<string, PluginFacts>, id: string, edges: (f: PluginFacts) => string[], seen = new Set<string>()): Set<string> {
  for (const dep of edges(all.get(id) ?? { hard: [], optional: [], provides: [], gets: new Set(), has: new Set() })) {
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
      for (const service of new Set([...f.gets, ...f.has])) {
        const owner = providerOf.get(service)
        if (!owner || owner === id || declared.has(owner)) continue
        missing.push(`${id} uses "${service}": add '${owner}' to its dependsOn or optionalDependsOn`)
      }
    }
    expect(missing).toEqual([])
  })

  it('depends hard on the provider of a service it never checks for', () => {
    const missing: string[] = []
    for (const [id, f] of all) {
      const hard = reach(all, id, (x) => x.hard)
      for (const service of f.gets) {
        const owner = providerOf.get(service)
        if (!owner || owner === id || f.has.has(service) || hard.has(owner)) continue
        missing.push(`${id} gets "${service}" without services.has: add '${owner}' to its dependsOn, or check first`)
      }
    }
    expect(missing).toEqual([])
  })
})
