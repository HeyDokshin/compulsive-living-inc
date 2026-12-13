import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, posix, relative, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const SRC = resolve(ROOT, 'src')

const SIM_DIRS = ['config', 'content', 'ecs', 'events', 'input', 'interact', 'loop', 'mods', 'registry', 'save', 'time', 'util', 'world']

function walkTs(dir: string, out: string[] = []): string[] {
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === '__boundary_test_tmp__') continue
    const full = resolve(dir, ent.name)
    if (ent.isDirectory()) walkTs(full, out)
    else if (/\.(ts|tsx)$/.test(ent.name) && !ent.name.endsWith('.d.ts')) out.push(full)
  }
  return out
}

function collectSpecifiers(source: string): string[] {
  const specs: string[] = []
  const staticRe = /^\s*(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/gm
  for (const m of source.matchAll(staticRe)) specs.push(m[1]!)
  const dynamicRe = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g
  for (const m of source.matchAll(dynamicRe)) specs.push(m[1]!)
  return specs
}

describe('architecture layer boundaries', () => {
  it('keeps plugins importing/re-exporting only @sdk or local files within their own folder', () => {
    const pluginsDir = resolve(SRC, 'plugins')
    const violations: string[] = []
    for (const file of walkTs(pluginsDir)) {
      const relFromPlugins = relative(pluginsDir, file).split('\\').join('/')
      const pluginRoot = relFromPlugins.split('/')[0]!
      const fileDir = posix.dirname(relFromPlugins)
      for (const spec of collectSpecifiers(readFileSync(file, 'utf8'))) {
        if (spec === '@sdk') continue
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
        if (spec === '@sdk' || spec.startsWith('@sdk/')) {
          violations.push(`${rel}: imports "${spec}"`)
        }
        if (spec.startsWith('.')) {
          const target = posix.normalize(posix.join(posix.dirname(rel), spec))
          if (target.startsWith('src/plugins')) violations.push(`${rel}: imports "${spec}"`)
        } else if (spec.includes('plugins/')) {
          violations.push(`${rel}: imports "${spec}"`)
        }
      }
    }
    expect(violations).toEqual([])
  })

  it('enforces plugin boundary rules via oxlint on fixture files', () => {
    const tmpDir = resolve(SRC, 'plugins/__boundary_test_tmp__')
    const bin = resolve(ROOT, 'node_modules/.bin/oxlint')
    const lintFile = (name: string, code: string): { ok: boolean; output: string } => {
      const target = resolve(tmpDir, name)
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

    try {
      const good = lintFile('good.ts', `import { definePlugin } from '@sdk'\nimport { helper } from './local'\nexport { helper, definePlugin }\n`)
      expect(good.ok).toBe(true)

      const badEngineAlias = lintFile('bad-alias.ts', `import { Game } from '@engine/Game'\nexport { Game }\n`)
      expect(badEngineAlias.ok).toBe(false)

      const badThree = lintFile('bad-three.ts', `import { Scene } from 'three'\nexport { Scene }\n`)
      expect(badThree.ok).toBe(false)

      const badRelative = lintFile('bad-rel.ts', `import { Game } from '../../engine/Game'\nexport { Game }\n`)
      expect(badRelative.ok).toBe(false)

      const badReexport = lintFile('bad-reexport.ts', `export { Game } from '@engine/Game'\n`)
      expect(badReexport.ok).toBe(false)
    } finally {
      rmSync(tmpDir, { recursive: true, force: true })
    }
  })
})
