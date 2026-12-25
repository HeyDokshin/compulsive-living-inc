import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

/** The repository root, found from wherever a test lies (tests move; the root doesn't). */
export const ROOT = ((): string => {
  let dir = import.meta.dirname
  while (!existsSync(resolve(dir, 'package.json'))) {
    const up = dirname(dir)
    if (up === dir) throw new Error('package.json not found above the tests')
    dir = up
  }
  return dir
})()

export const SRC = resolve(ROOT, 'src')

/** boundaries.test.ts writes its fixtures here and takes them away while other tests run: a file listed may be gone when read. */
const FIXTURES = '__boundary_test_tmp__'

/** Every .ts / .tsx file under a folder (no .d.ts), full paths. */
export function walkTs(dir: string, out: string[] = []): string[] {
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === FIXTURES) continue
    const full = resolve(dir, ent.name)
    if (ent.isDirectory()) walkTs(full, out)
    else if (/\.(ts|tsx)$/.test(ent.name) && !ent.name.endsWith('.d.ts')) out.push(full)
  }
  return out
}

/** Every file under a folder whose name matches, full paths. */
export function walk(dir: string, name: RegExp, out: string[] = []): string[] {
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === FIXTURES) continue
    const full = resolve(dir, ent.name)
    if (ent.isDirectory()) walk(full, name, out)
    else if (name.test(ent.name)) out.push(full)
  }
  return out.sort()
}

/** The whole source text of each plugin in src/plugins, by plugin id (its folder). */
export function pluginSources(): Map<string, string> {
  const dir = resolve(SRC, 'plugins')
  const out = new Map<string, string>()
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (!ent.isDirectory() || ent.name.startsWith('__')) continue
    out.set(
      ent.name,
      walkTs(resolve(dir, ent.name))
        .map((f) => readFileSync(f, 'utf8'))
        .join('\n'),
    )
  }
  return out
}
