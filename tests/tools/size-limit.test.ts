/** The one-file game may not outgrow the limit: GitHub takes no file over 100 MiB, and publishing would fail on it. */
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { repoPath, repoText } from '../helpers/content'

const dir = mkdtempSync(join(tmpdir(), 'size-limit-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

/** The check on a file of so many bytes (a hole on the disk: it takes no room). */
function check(bytes: number, ...more: string[]) {
  const file = join(dir, 'index.html')
  writeFileSync(file, '')
  truncateSync(file, bytes)
  const done = spawnSync(process.execPath, [repoPath('tools/size_limit.mjs'), file, ...more], { encoding: 'utf8' })
  return { code: done.status, said: done.stdout + done.stderr }
}

describe('the limit on the size of the build', () => {
  it('lets a file of the limit through, and stops one a byte larger, saying how large it is', () => {
    expect(check(100_000_000).code).toBe(0)
    const over = check(100_000_001)
    expect(over.code).toBe(1)
    expect(over.said).toContain('100000001')
  })

  it('may be another one, but not none', () => {
    expect(check(11, '10').code).toBe(1)
    expect(check(10, '10').code).toBe(0)
    expect(check(10, 'ten').code).toBe(2)
  })

  it('is kept by the pull request’s Size job, and before a build is handed on to be published', () => {
    const step = 'run: node tools/size_limit.mjs dist/index.html'
    const size = repoText('.github/workflows/test.yml')
      .split(/^ {2}(?=[\w-]+:$)/m)
      .find((job) => job.startsWith('size:'))
    expect(size).toContain(step)
    const lines = repoText('.github/workflows/publish.yml').split('\n')
    const built = lines.findIndex((l) => l.trim() === '- run: npm run build')
    expect(built).toBeGreaterThan(0)
    expect(lines[built + 1]).toContain(step)
  })
})
