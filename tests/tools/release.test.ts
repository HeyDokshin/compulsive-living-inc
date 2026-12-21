/** The release rule (HEY-167): every pull request raises the version and describes it. */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { compareVersions, releaseProblems } from '../../tools/release.mjs'

const ok = { version: '0.65.0', lockVersion: '0.65.0', base: '0.64.1', changelog: '# Changelog\n\n## 0.65.0\n\n- things\n' }

describe('release rule', () => {
  it('orders versions by number, not by text', () => {
    expect(compareVersions('0.10.0', '0.9.9')).toBe(1)
    expect(compareVersions('1.0.0', '1.0.0')).toBe(0)
    expect(compareVersions('0.64.1', '0.65.0')).toBe(-1)
    expect(compareVersions('0.65', '0.64.1')).toBeNull()
  })

  it('lets a raised, described version in', () => {
    expect(releaseProblems(ok)).toEqual([])
  })

  it('stops the same or a lower version, a stale lock file and a missing changelog section', () => {
    expect(releaseProblems({ ...ok, version: '0.64.1', lockVersion: '0.64.1', changelog: '## 0.64.1' })).toHaveLength(1)
    expect(releaseProblems({ ...ok, base: '0.66.0' })).toHaveLength(1)
    expect(releaseProblems({ ...ok, lockVersion: '0.64.1' })).toHaveLength(1)
    expect(releaseProblems({ ...ok, changelog: '## 0.65.0-beta\n## 0.65.00' })).toHaveLength(1)
  })

  it('holds for this tree: package.json, the lock file and the changelog agree', () => {
    const version = JSON.parse(readFileSync('package.json', 'utf8')).version as string
    const problems = releaseProblems({
      version,
      lockVersion: JSON.parse(readFileSync('package-lock.json', 'utf8')).version,
      base: '0.0.0',
      changelog: readFileSync('CHANGELOG.md', 'utf8'),
    })
    expect(problems).toEqual([])
  })
})
