import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, posix, relative, resolve } from 'node:path'
import { ROOT, SRC, walkTs } from './sources'

/** Folders of the engine that draw the game, or hand the drawing to plugins: these may lean on three.js. */
const SCREEN_DIRS = ['debug', 'fx', 'models', 'plugins', 'render']
/** Every other folder of the engine is the simulation — a new one too, unless it is put on the list above on purpose. */
const SIM_DIRS = readdirSync(resolve(SRC, 'engine'), { withFileTypes: true })
  .filter((d) => d.isDirectory() && !SCREEN_DIRS.includes(d.name))
  .map((d) => d.name)

function collectSpecifiers(source: string): string[] {
  const specs: string[] = []
  const staticRe = /^\s*(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/gm
  for (const m of source.matchAll(staticRe)) specs.push(m[1]!)
  const dynamicRe = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g
  for (const m of source.matchAll(dynamicRe)) specs.push(m[1]!)
  return specs
}

describe('architecture layer boundaries', () => {
  it('keeps plugins importing/re-exporting only @sdk, @shared or local files within their own folder', () => {
    const pluginsDir = resolve(SRC, 'plugins')
    const violations: string[] = []
    for (const file of walkTs(pluginsDir)) {
      const relFromPlugins = relative(pluginsDir, file).split('\\').join('/')
      const pluginRoot = relFromPlugins.split('/')[0]!
      const fileDir = posix.dirname(relFromPlugins)
      for (const spec of collectSpecifiers(readFileSync(file, 'utf8'))) {
        if (spec === '@sdk' || /^@shared\/\w+$/.test(spec)) continue
        if (spec.startsWith('./') || spec.startsWith('../')) {
          const target = posix.normalize(posix.join(fileDir, spec))
          if (!target.startsWith(`${pluginRoot}/`) && target !== pluginRoot) {
            violations.push(`${relFromPlugins}: escapes plugin via "${spec}"`)
          }
          continue
        }
        violations.push(`${relFromPlugins}: forbidden specifier "${spec}"`)
      }
    }
    expect(violations).toEqual([])
  })

  it('keeps simulation modules free of three.js, @sdk, and external plugins', () => {
    const violations: string[] = []
    for (const sub of SIM_DIRS) {
      for (const file of walkTs(resolve(SRC, 'engine', sub))) {
        const rel = relative(ROOT, file).split('\\').join('/')
        for (const spec of collectSpecifiers(readFileSync(file, 'utf8'))) {
          if (spec === 'three' || spec.startsWith('three/') || spec === '@sdk' || spec.includes('/sdk')) {
            violations.push(`${rel}: forbidden specifier "${spec}"`)
          }
          if (spec.includes('/plugins/')) {
            const resolved = posix.normalize(posix.join(posix.dirname(rel), spec))
            if (!resolved.startsWith('src/engine/plugins/')) violations.push(`${rel}: forbidden plugin specifier "${spec}"`)
          }
        }
      }
    }
    expect(violations).toEqual([])
  })

  it('keeps src/engine free of @sdk and src/plugins imports', () => {
    const engineDir = resolve(SRC, 'engine')
    const violations: string[] = []
    for (const file of walkTs(engineDir)) {
      const rel = relative(ROOT, file).split('\\').join('/')
      for (const spec of collectSpecifiers(readFileSync(file, 'utf8'))) {
        if (spec === '@sdk' || spec.startsWith('@sdk/') || spec.startsWith('@shared/')) {
          violations.push(`${rel}: imports "${spec}"`)
        }
        if (spec.startsWith('.')) {
          const target = posix.normalize(posix.join(posix.dirname(rel), spec))
          if (target.startsWith('src/plugins') || target.startsWith('src/shared')) violations.push(`${rel}: imports "${spec}"`)
        } else if (spec.includes('plugins/')) {
          violations.push(`${rel}: imports "${spec}"`)
        }
      }
    }
    expect(violations).toEqual([])
  })

  it('keeps src/shared to types of the engine and its own files', () => {
    const violations: string[] = []
    for (const file of walkTs(resolve(SRC, 'shared'))) {
      const rel = relative(ROOT, file).split('\\').join('/')
      const source = readFileSync(file, 'utf8')
      for (const spec of collectSpecifiers(source)) {
        if (spec.startsWith('./')) continue
        const target = spec.startsWith('../') ? posix.normalize(posix.join(posix.dirname(rel), spec)) : spec
        const typeOnly = new RegExp(`^import type [^\\n]*['"]${spec.replaceAll('.', '\\.')}['"]`, 'm').test(source)
        if (!(target.startsWith('src/engine/') && typeOnly)) violations.push(`${rel}: imports "${spec}"`)
      }
    }
    expect(violations).toEqual([])
  })

  it('enforces plugin boundary rules via oxlint on fixture files', () => {
    const tmpDir = resolve(SRC, 'plugins/__boundary_test_tmp__')
    const bin = resolve(ROOT, 'node_modules/.bin/oxlint')
    const lintFile = (name: string, code: string): { ok: boolean; output: string } => {
      // a folder deeper than a plugin's own files: tests that read `src/plugins/*/*.ts` while this runs don't see them
      const target = resolve(tmpDir, 'fixtures', name)
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, code)
      try {
        const output = execFileSync(bin, ['--deny-warnings', target], { cwd: ROOT, encoding: 'utf8', stdio: 'pipe' })
        return { ok: true, output }
      } catch (e) {
        const err = e as { stdout?: string; stderr?: string }
        return { ok: false, output: `${err.stdout ?? ''}${err.stderr ?? ''}` }
      }
    }

    // (what a run that was cut short left behind)
    rmSync(tmpDir, { recursive: true, force: true })
    try {
      const good = lintFile('good.ts', `import { definePlugin } from '@sdk'\nimport { helper } from './local'\nexport { helper, definePlugin }\n`)
      expect(good.ok).toBe(true)

      const badEngineAlias = lintFile('bad-alias.ts', `import { Game } from '@engine/Game'\nexport { Game }\n`)
      expect(badEngineAlias.ok).toBe(false)
      expect(badEngineAlias.output).toContain('no-restricted-imports')

      const badThree = lintFile('bad-three.ts', `import { Scene } from 'three'\nexport { Scene }\n`)
      expect(badThree.ok).toBe(false)
      expect(badThree.output).toContain('no-restricted-imports')

      // (the node materials' language: a plugin gets it from `api.render.nodes()`)
      const badTsl = lintFile('bad-tsl.ts', `import { vec3 } from 'three/tsl'\nexport { vec3 }\n`)
      expect(badTsl.ok).toBe(false)
      expect(badTsl.output).toContain('no-restricted-imports')

      const badRelative = lintFile('bad-rel.ts', `import { Game } from '../../engine/Game'\nexport { Game }\n`)
      expect(badRelative.ok).toBe(false)
      expect(badRelative.output).toContain('no-restricted-imports')

      const shared = lintFile('shared.ts', `import { catchSpray } from '@shared/catchSpray'\nexport { catchSpray }\n`)
      expect(shared.ok).toBe(true)

      const badReexport = lintFile('bad-reexport.ts', `export { Game } from '@engine/Game'\n`)
      expect(badReexport.ok).toBe(false)
    } finally {
      rmSync(tmpDir, { recursive: true, force: true })
    }
  })
})
