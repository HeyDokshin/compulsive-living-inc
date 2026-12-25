import { describe, expect, it } from 'vitest'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { ROOT } from './sources'

/**
 * Docs and comments name files; files move. These checks fail when a link or a named path leads
 * nowhere, and say where — so a move is finished only when the words about it are right too.
 */

/** Not read: history (what was true then), plans and specs of single tasks, things that aren't ours; and every dot-folder (other checkouts live in one). */
// (`__boundary_test_tmp__`: boundaries.test.ts writes its fixtures there and takes them away while this runs)
const SKIP_DIRS = new Set(['node_modules', 'dist', 'e2e-report', 'e2e-results', 'incoming', 'superpowers', '__boundary_test_tmp__'])
const SKIP_FILES = new Set(['CHANGELOG.md'])

/** Paths a document names on purpose though they aren't there: `file → why`. */
const NOT_THERE: Record<string, string> = {
  'tests/e2e/fixtures/island.json': 'docs/08-master-plan.md, task 0.3: a fixture that was planned, not made',
  // docs/en/plugin-guide.md: the plugin its reader writes
  'src/plugins/doorstep/index.ts': 'the tutorial plugin',
  'src/plugins/doorstep/schedule.ts': 'the tutorial plugin',
  'src/plugins/doorstep/strings.ts': 'the tutorial plugin',
  'tests/plugins/doorstep/doorstep.test.ts': 'the tutorial plugin',
}

function walk(dir: string, take: (name: string) => boolean, out: string[] = []): string[] {
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(ent.name) || ent.name.startsWith('.')) continue
    const full = resolve(dir, ent.name)
    if (ent.isDirectory()) walk(full, take, out)
    else if (take(ent.name) && !SKIP_FILES.has(ent.name)) out.push(full)
  }
  return out
}

const rel = (file: string): string => relative(ROOT, file).split('\\').join('/')

/** A path as written, without what follows it: `file.md#part`, `file.ts:12`, `file.ts:12,40-44`. */
const bare = (path: string): string => path.replace(/#.*$/, '').replace(/:[\d,\-–]+$/, '')

describe('docs and comments point at files that exist', () => {
  const docs = walk(ROOT, (n) => n.endsWith('.md'))

  it('reads the documents', () => {
    expect(docs.length).toBeGreaterThan(10)
  })

  it('markdown links lead to a file', () => {
    const broken: string[] = []
    for (const file of docs) {
      const text = readFileSync(file, 'utf8')
      for (const m of text.matchAll(/\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g)) {
        const target = m[1]!
        if (/^(https?:|mailto:|#)/.test(target)) continue
        const path = bare(decodeURIComponent(target))
        if (path && !existsSync(resolve(dirname(file), path))) broken.push(`${rel(file)}: link to "${target}"`)
      }
    }
    expect(broken).toEqual([])
  })

  it('files named in documents exist (`src/…`, `tests/…`, `docs/…` with an extension)', () => {
    const missing: string[] = []
    for (const file of docs) {
      const text = readFileSync(file, 'utf8')
      for (const m of text.matchAll(/`((?:src|tests|docs)\/[^`\s]+)`/g)) {
        const named = m[1]!
        // patterns and placeholders: `tests/plugins/<id>/`, `src/**/*.ts`, `docs/09…18`
        if (/[<>*{}…$]|\.\.\./.test(named)) continue
        const path = bare(named)
        if (!/\.[a-z0-9]+$/i.test(path) || NOT_THERE[path]) continue
        if (!existsSync(resolve(ROOT, path))) missing.push(`${rel(file)}: \`${named}\``)
      }
    }
    expect(missing).toEqual([])
  })

  it('tests named in code, content and tools exist ("tested in tests/…")', () => {
    const sources = ['src', 'content', 'tools', 'mods', 'config'].flatMap((d) => walk(resolve(ROOT, d), (n) => /\.(ts|tsx|mjs|js|py|json5)$/.test(n)))
    const missing: string[] = []
    for (const file of sources) {
      const text = readFileSync(file, 'utf8')
      for (const m of text.matchAll(/\btests\/[\w./-]+\.(?:test|e2e)\.ts\b/g)) {
        if (!existsSync(resolve(ROOT, m[0]))) missing.push(`${rel(file)}: ${m[0]}`)
      }
    }
    expect(missing).toEqual([])
  })

  it('keeps the list of exceptions true', () => {
    const stale = Object.keys(NOT_THERE).filter((path) => existsSync(resolve(ROOT, path)))
    expect(stale).toEqual([])
  })
})

describe('the English guides leave nothing out', () => {
  const read = (file: string) => readFileSync(resolve(ROOT, file), 'utf8')

  it('the project structure names every plugin, engine folder, tool and workflow', () => {
    const guide = read('docs/en/project-structure.md')
    const inside = (dir: string) =>
      readdirSync(resolve(ROOT, dir), { withFileTypes: true })
        .filter((e) => !e.name.startsWith('.') && !SKIP_DIRS.has(e.name))
        .map((e) => ({ path: `${dir}/${e.name}${e.isDirectory() ? '/' : ''}`, name: e.name, folder: e.isDirectory() }))
    const missing = [
      ...[...inside('src/plugins'), ...inside('src/engine')].filter((e) => e.folder && !guide.includes(`\`${e.name}\``)),
      ...inside('tools').filter((e) => !guide.includes(`\`${e.path}\``)),
      ...inside('.github/workflows').filter((e) => !guide.includes(`\`${e.name}\``)),
    ].map((e) => e.path)
    expect(missing).toEqual([])
  })

  it('the key table has every key and gamepad button the game binds', () => {
    const guide = read('docs/en/getting-started.md')
    const [keys, pad] = [new Set<string>(), new Set<string>()]
    for (const row of guide.split('\n').filter((l) => l.startsWith('|'))) {
      const [, first = '', second = ''] = row.split('|')
      for (const m of first.matchAll(/`([^`]+)`/g)) for (const k of m[1]!.split(' ')) keys.add(k)
      for (const m of second.matchAll(/`(\d+)`/g)) pad.add(m[1]!)
    }
    // (as `api.input.action` and the engine's `input.define` name them; the arrows, the numbers and the d-pad are rows of words)
    const binds = /\.(?:action|define)\([^[\]]*\[((?:'\w+'(?:, )?)+)\]/g
    const missing = new Set<string>()
    for (const file of walk(resolve(ROOT, 'src'), (n) => /\.tsx?$/.test(n)))
      for (const bound of readFileSync(file, 'utf8').matchAll(binds))
        for (const [, code = ''] of bound[1]!.matchAll(/'(\w+)'/g)) {
          const key = /^Key([A-Z])$/.exec(code)?.[1] ?? /^(?:F\d+|Space|Enter|Tab|Page\w+)$/.exec(code)?.[0]
          const button = /^Pad(\d|1[01])$/.exec(code)?.[1]
          if (key && !keys.has(key)) missing.add(`${key} (${rel(file)})`)
          if (button && !pad.has(button)) missing.add(`gamepad ${button} (${rel(file)})`)
        }
    expect(keys.size).toBeGreaterThan(15)
    expect([...missing]).toEqual([])
  })
})
