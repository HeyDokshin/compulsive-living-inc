/** The simulation needs nothing to show it: what `GameCore` imports, all the way down, has no three.js and no UI in it. */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { expect, it } from 'vitest'
import { SRC } from './sources'

/** Packages the simulation may not lean on. */
const SCREEN = ['three', 'preact', 'tweakpane']
const IMPORT = /^(?:import|export)\s+(type\s+)?[^'"]*?from\s+['"]([^'"]+)['"]|^import\s+['"]([^'"]+)['"]/gm

function file(from: string, spec: string): string | undefined {
  const base = resolve(dirname(from), spec.split('?')[0]!)
  return [`${base}.ts`, `${base}.tsx`, resolve(base, 'index.ts')].find((f) => existsSync(f))
}

/** Every file reached from `entry` by imports that are not type-only, and the packages they bring in (each with the file that asks for it). */
function reach(entry: string) {
  const files = new Set<string>()
  const packages = new Map<string, string>()
  const walk = (f: string) => {
    if (files.has(f)) return
    files.add(f)
    for (const m of readFileSync(f, 'utf8').matchAll(IMPORT)) {
      if (m[1]) continue
      const spec = (m[2] ?? m[3])!
      if (spec.startsWith('.')) {
        const to = file(f, spec)
        if (to) walk(to)
      } else if (!packages.has(spec)) packages.set(spec, relative(SRC, f))
    }
  }
  walk(entry)
  return { files, packages }
}

it('GameCore reaches no three.js and no UI', () => {
  const { files, packages } = reach(resolve(SRC, 'engine/GameCore.ts'))
  expect(files.size).toBeGreaterThan(30)
  const leaks = [...packages].filter(([name]) => SCREEN.some((s) => name === s || name.startsWith(`${s}/`))).map(([name, by]) => `${name} (by ${by})`)
  expect(leaks).toEqual([])
  // nor the renderer, the sound or the page by another road
  const shown = [...files]
    .map((f) => relative(SRC, f))
    .filter((f) => /^engine\/(ui\/UiHost|audio\/Audio|input|debug|fx\/Particles|render\/(Renderer|IsoCamera))/.test(f))
  expect(shown).toEqual([])
})
