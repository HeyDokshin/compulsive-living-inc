/** `node tools/untranslated.mjs --write` (HEY-124): records that there is less Russian without English, never more. */
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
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
function write(recorded: Counts, files: Record<string, string>) {
  writeFileSync(list(), JSON.stringify({ texts: {}, locales: {}, content: {}, ...recorded }))
  for (const [path, text] of Object.entries(files)) writeFileSync(join(root, path), text)
  const done = spawnSync(process.execPath, [join(root, 'tools/untranslated.mjs'), '--write'], { cwd: root, encoding: 'utf8' })
  return { code: done.status, said: done.stderr, now: JSON.parse(readFileSync(list(), 'utf8')) as Required<Counts> }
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
