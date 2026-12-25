/** `node tools/untranslated.mjs --write` (HEY-124): records that there is less Russian without English, never more. */
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { repoPath } from '../helpers/content'

// the real tool in a small repository of its own (it reads and writes beside itself)
let root = ''
beforeEach(() => {
  // (macOS keeps its temporary folder behind a link, and the tool compares its own path with the one it was called by)
  root = realpathSync(mkdtempSync(join(tmpdir(), 'untranslated-')))
  for (const dir of ['tools', 'src', 'content', 'tests/architecture']) mkdirSync(join(root, dir), { recursive: true })
  cpSync(repoPath('tools/untranslated.mjs'), join(root, 'tools/untranslated.mjs'))
  symlinkSync(repoPath('node_modules'), join(root, 'node_modules'))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

type Counts = { texts?: Record<string, number>; locales?: Record<string, number>; content?: Record<string, number> }
const list = () => join(root, 'tests/architecture/untranslated.json')
const record = (recorded: Counts) => writeFileSync(list(), JSON.stringify({ texts: {}, locales: {}, content: {}, ...recorded }))
// (called from a git hook, git would pass its own repository down: the small one must be found by its folder)
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')))
const run = (command: string, ...args: string[]) => spawnSync(command, args, { cwd: root, env, encoding: 'utf8' })
function tool() {
  const done = run(process.execPath, join(root, 'tools/untranslated.mjs'), '--write')
  return { code: done.status, said: done.stderr }
}
const recordedNow = () => JSON.parse(readFileSync(list(), 'utf8')) as Required<Counts>
function write(recorded: Counts, files: Record<string, string>) {
  record(recorded)
  for (const [path, text] of Object.entries(files)) writeFileSync(join(root, path), text)
  return { ...tool(), now: recordedNow() }
}

it.each([
  ['texts', { 'src/a.ts': "export const a = 'Лопата'\n" }, 'src/a.ts'],
  ['locales', { 'src/a.ts': "export const a = (1).toLocaleString('ru-RU')\n" }, 'src/a.ts'],
  ['content', { 'content/a.json5': "{ name: 'Лопата' }" }, 'content/a.json5'],
] as const)('refuses to record more %s, and names the file', (kind, files, path) => {
  const { code, said, now } = write({}, files)
  expect(code).not.toBe(0)
  expect(said).toContain(`${path}: 1 (was 0)`)
  expect(now[kind]).toEqual({})
})

it('records less', () => {
  const { code, said, now } = write({ texts: { 'src/a.ts': 2, 'src/b.ts': 3 } }, { 'src/a.ts': "export const a = 'Лопата'\n" })
  expect(code, said).toBe(0)
  expect(now.texts).toEqual({ 'src/a.ts': 1 })
})

it('records a file split in two: as much as before, in new places', () => {
  const { code, said, now } = write({ texts: { 'src/a.ts': 2 } }, { 'src/a.ts': "export const a = 'Лопата'\n", 'src/a-part.ts': "export const b = 'Грабли'\n" })
  expect(code, said).toBe(0)
  expect(said).toContain('src/a-part.ts: 1 (was 0)')
  expect(now.texts).toEqual({ 'src/a-part.ts': 1, 'src/a.ts': 1 })
})

describe('a list that cannot be read', () => {
  const CONFLICT =
    '{\n<<<<<<< HEAD\n  "texts": { "src/a.ts": 2 },\n=======\n  "texts": { "src/a.ts": 3 },\n>>>>>>> other\n  "locales": {},\n  "content": {}\n}\n'
  function commit(recorded: Counts) {
    record(recorded)
    const git = ['-c', 'user.name=t', '-c', 'user.email=t@localhost', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null']
    for (const args of [
      ['init', '-q'],
      ['add', 'tests'],
      [...git, 'commit', '-qm', 'list'],
    ])
      expect(run('git', ...args).status, args.join(' ')).toBe(0)
  }

  it.each([
    ['with the marks of a merge', () => writeFileSync(list(), CONFLICT)],
    ['that is gone', () => rmSync(list())],
  ])('%s: written anew when there is no more than in the last commit', (_, spoil) => {
    commit({ texts: { 'src/a.ts': 2 } })
    writeFileSync(join(root, 'src/a.ts'), "export const a = 'Лопата'\n")
    spoil()
    const { code, said } = tool()
    expect(code, said).toBe(0)
    expect(recordedNow().texts).toEqual({ 'src/a.ts': 1 })
  })

  it('is no way round the rule: more than in the last commit is refused, and the file is left as it was', () => {
    commit({})
    writeFileSync(join(root, 'src/a.ts'), "export const a = 'Лопата'\n")
    writeFileSync(list(), CONFLICT)
    const { code, said } = tool()
    expect(code).toBe(1)
    expect(said).toContain('src/a.ts: 1 (was 0)')
    expect(readFileSync(list(), 'utf8')).toBe(CONFLICT)
  })

  it('and none in git to compare with: says what to do, in words', () => {
    writeFileSync(list(), CONFLICT)
    const { code, said } = tool()
    expect(code).toBe(1)
    expect(said).toContain('git checkout --ours')
    expect(said).not.toContain('SyntaxError')
    expect(readFileSync(list(), 'utf8')).toBe(CONFLICT)
  })
})
