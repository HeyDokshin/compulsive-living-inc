import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { walk, walkTs } from './sources'

describe('listing the sources', () => {
  let dir: string
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'sources-'))
    mkdirSync(join(dir, 'farm'))
    mkdirSync(join(dir, '__boundary_test_tmp__/fixtures'), { recursive: true })
    writeFileSync(join(dir, 'farm/index.ts'), '')
    writeFileSync(join(dir, '__boundary_test_tmp__/fixtures/bad-alias.ts'), '')
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  // boundaries.test.ts takes its fixtures away while other files run: a listed one may be gone when it is read
  it.each([
    ['walk', () => walk(dir, /\.ts$/)],
    ['walkTs', () => walkTs(dir)],
  ])('%s leaves out the fixtures of boundaries.test.ts', (_, list) => {
    expect(list().map((f) => relative(dir, f))).toEqual([join('farm', 'index.ts')])
  })
})
