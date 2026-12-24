/** The release rule (HEY-167): every pull request is described and becomes its own version. */
import { describe, expect, it } from 'vitest'
import { repoText } from '../helpers/content'
import { assembleChangelog, compareVersions, fragmentNames, nextVersion, parseFragment, releaseProblems } from '../../tools/release.mjs'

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
    expect(releaseProblems({ ...ok, version: '0.64.1', lockVersion: '0.64.1', changelog: '## 0.64.1' })).toEqual([
      expect.stringContaining('0.64.1 is not above 0.64.1'),
    ])
    expect(releaseProblems({ ...ok, base: '0.66.0' })).toEqual([expect.stringContaining('0.65.0 is not above 0.66.0')])
    expect(releaseProblems({ ...ok, lockVersion: '0.64.1' })).toEqual([expect.stringContaining('package-lock.json says 0.64.1')])
    expect(releaseProblems({ ...ok, changelog: '## 0.65.0-beta\n## 0.65.00' })).toEqual(['CHANGELOG.md has no "## 0.65.0" section'])
  })

  it('lets a pull request in with a file of changes and the version left alone', () => {
    const added = [{ name: 'pier.md', text: '### Pier\n\n- A longer pier.\n' }]
    expect(releaseProblems({ ...ok, version: '0.64.1', lockVersion: '0.64.1', changelog: '## 0.64.1', added })).toEqual([])
    // not both ways at once: the version is raised on main
    expect(releaseProblems({ ...ok, added })).toEqual([expect.stringContaining('the version is raised on main')])
    expect(releaseProblems({ ...ok, version: '0.64.1', lockVersion: '0.64.1', added: [{ name: 'empty.md', text: '---\nbump: minor\n---\n' }] })).toEqual([
      expect.stringMatching(/^changes\/empty\.md /),
    ])
  })

  it('reads a file of changes: the size of the step and the text', () => {
    expect(parseFragment('### Pier\n\n- Longer.\n')).toEqual({ bump: 'patch', body: '### Pier\n\n- Longer.', problem: null })
    expect(parseFragment('---\nbump: minor\n---\n\n### Pier\n')).toEqual({ bump: 'minor', body: '### Pier', problem: null })
    expect(parseFragment('---\nbump: huge\n---\n### Pier\n').problem).toContain('huge')
    expect(parseFragment('---\nsize: minor\n---\n### Pier\n').problem).toContain('bump')
    expect(parseFragment('## 0.80.0\n\n- Pier.\n').problem).toContain('###')
  })

  it('steps the version by the largest change and writes the section above the newest', () => {
    expect(nextVersion('0.79.1', ['patch', 'patch'])).toBe('0.79.2')
    expect(nextVersion('0.79.1', ['patch', 'minor'])).toBe('0.80.0')
    expect(nextVersion('0.79.1', ['major', 'minor'])).toBe('1.0.0')
    expect(nextVersion('0.79', ['patch'])).toBeNull()
    const log = '# Changes\n\nIntro.\n\n## 0.79.1\n\n- old\n'
    expect(assembleChangelog(log, '0.79.2', ['### A\n\n- a', '### B\n\n- b'])).toBe(
      '# Changes\n\nIntro.\n\n## 0.79.2\n\n### A\n\n- a\n\n### B\n\n- b\n\n## 0.79.1\n\n- old\n',
    )
    expect(releaseProblems({ version: '0.79.2', lockVersion: '0.79.2', base: '0.79.1', changelog: assembleChangelog(log, '0.79.2', ['- a']) })).toEqual([])
  })

  it('holds for this tree: every file of changes/ can be read', () => {
    const wrong = fragmentNames()
      .map((name) => ({ name, ...parseFragment(repoText(`changes/${name}`)) }))
      .filter((f) => f.problem)
      .map((f) => `changes/${f.name} ${f.problem}`)
    expect(wrong).toEqual([])
  })

  it('holds for this tree: package.json, the lock file and the changelog agree', () => {
    const version = JSON.parse(repoText('package.json')).version as string
    const problems = releaseProblems({
      version,
      lockVersion: JSON.parse(repoText('package-lock.json')).version,
      base: '0.0.0',
      changelog: repoText('CHANGELOG.md'),
    })
    expect(problems).toEqual([])
  })
})
