/**
 * Publishing (.github/workflows/publish.yml, mac-app.yml): a version gets its release from the web build alone,
 * the macOS app joins it when a runner built it, and an old run takes neither the page nor the "Latest" mark from
 * a newer version. Workflows run only on GitHub, so here the scripts of their steps are run against a stand-in
 * for `gh` and `git`, and what holds the jobs together is read from the files.
 */
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { repoPath, repoText } from '../helpers/content'

const MAC = '.github/workflows/mac-app.yml'
const publish = repoText('.github/workflows/publish.yml')
const mac = existsSync(repoPath(MAC)) ? repoText(MAC) : ''

/** The lines under `key:` that are indented deeper than it. */
function block(text: string, key: string): string {
  const lines = text.split('\n')
  const from = lines.findIndex((l) => l.trim() === `${key}:`)
  if (from < 0) return ''
  const depth = lines[from]!.search(/\S/)
  const end = lines.findIndex((l, i) => i > from && l.trim() !== '' && l.search(/\S/) <= depth)
  return lines.slice(from + 1, end < 0 ? undefined : end).join('\n')
}

/** The shell script of the step whose name starts so. */
function script(workflow: string, step: string): string {
  const lines = workflow.split('\n')
  const at = lines.findIndex((l) => l.trim().startsWith(`- name: ${step}`))
  const run = lines.findIndex((l, i) => i > at && l.trim() === 'run: |')
  if (at < 0 || run < 0) throw new Error(`no step "${step}" with a script`)
  const depth = lines[run + 1]!.search(/\S/)
  const end = lines.findIndex((l, i) => i > run && l.trim() !== '' && l.search(/\S/) < depth)
  return lines
    .slice(run + 1, end < 0 ? undefined : end)
    .map((l) => l.slice(depth))
    .join('\n')
}

/** Answers what the test put into the environment and writes down what it was asked. */
const GH = `#!/bin/bash
echo "gh $*" >> "$LOG"
case "$1 $2" in
  "api repos/Owner/game/commits/gh-pages") [ -n "$LIVE" ] || { echo '{"message":"Not Found"}'; exit 1; }; echo "Play: $LIVE" ;;
  "api repos/Owner/game/compare/$LIVE...$BUILT_SHA") echo "$STATUS" ;;
  "api repos/Owner/game/commits/"*) [ -n "$TAG_AT" ] || { echo '{"message":"Not Found"}'; exit 1; }; echo "$TAG_AT" ;;
  "release list") [ -z "$RELEASES" ] || printf '%s\\n' $RELEASES ;;
  "release view")
    case " $RELEASES " in *" $3 "*) ;; *) exit 1 ;; esac
    [ "$4" != --json ] || printf '%s\\n' $ASSETS ;;
esac
`
/** The site as it is now is what the test put into `live`. */
const GIT = `#!/bin/bash
echo "git $*" >> "$LOG"
if [ "$1" = clone ]; then [ -d "$ROOT/live" ] && cp -R "$ROOT/live" "\${@: -1}"; fi
`
const SHA = 'a'.repeat(40)
const NEWER = 'b'.repeat(40)

let dir = ''
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'publish-'))
  mkdirSync(join(dir, 'bin'))
  mkdirSync(join(dir, 'dist'))
  mkdirSync(join(dir, 'out/web'), { recursive: true })
  for (const [name, text] of Object.entries({ gh: GH, git: GIT })) {
    writeFileSync(join(dir, 'bin', name), text)
    chmodSync(join(dir, 'bin', name), 0o755)
  }
  writeFileSync(join(dir, 'package.json'), '{ "version": "0.88.1" }')
  writeFileSync(join(dir, 'CHANGELOG.md'), '# Changes\n\n## 0.88.1\n\n### Pier\n\n- Longer.\n\n## 0.88.0\n\n- old\n')
  writeFileSync(join(dir, 'out/web/index.html'), 'game')
  writeFileSync(join(dir, 'dist/index.html'), 'all in one')
  mkdirSync(join(dir, 'dist/web/models'), { recursive: true })
  for (const file of ['index.html', 'manifest.webmanifest', 'sw.js', 'icon-1.png', 'models/boy-2.glb']) writeFileSync(join(dir, 'dist/web', file), 'new')
  writeFileSync(join(dir, 'dist/web/models.txt'), 'boy-2.glb\n')
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

/** Runs a step as GitHub does (`bash -e`) and gives the commands it sent out. */
function runStep(source: string, env: Record<string, string>) {
  writeFileSync(join(dir, 'step.sh'), source)
  const done = spawnSync('bash', ['-e', 'step.sh'], {
    cwd: dir,
    encoding: 'utf8',
    env: {
      PATH: `${join(dir, 'bin')}:${process.env.PATH}`,
      LOG: join(dir, 'log'),
      ROOT: dir,
      GITHUB_REPOSITORY: 'Owner/game',
      GITHUB_REPOSITORY_OWNER: 'Owner',
      GITHUB_STEP_SUMMARY: join(dir, 'summary'),
      BUILT_SHA: SHA,
      ...env,
    },
  })
  const log = existsSync(join(dir, 'log')) ? readFileSync(join(dir, 'log'), 'utf8') : ''
  return { code: done.status, said: done.stdout + done.stderr, log }
}

describe('what holds the jobs together', () => {
  it('the release waits for the web build, not for a Mac', () => {
    const release = block(publish, 'release')
    expect(/needs: (.*)/.exec(release)?.[1]).toBe('[version, web]')
    expect(publish).not.toMatch(/runs-on: macos/)
  })

  it('a later merge does not stop a run that has raised a version', () => {
    expect(block(publish, 'concurrency')).toMatch(/cancel-in-progress: false/)
  })

  it('the macOS app is built in a run of its own, outside the queue of publishing, and only added to a release', () => {
    expect(mac).toMatch(/runs-on: macos/)
    expect(block(mac, 'on')).toMatch(/workflow_dispatch:/)
    expect(block(mac, 'concurrency')).not.toMatch(/group: publish\b/)
    expect(mac).toMatch(/gh release upload/)
    expect(mac).not.toMatch(/gh release (create|edit|delete)/)
    expect(block(block(publish, 'release'), 'permissions')).toMatch(/actions: write/)
  })
})

describe('the page to play in the browser', () => {
  const step = script(publish, 'Publish to gh-pages')

  it.each([
    ['is published over an older version', { LIVE: NEWER, STATUS: 'ahead' }],
    ['is published when there is none yet', { LIVE: '' }],
    ['is published again by a second try of the same run', { LIVE: SHA, STATUS: 'identical' }],
  ])('%s', (_, env) => {
    const { code, said, log } = runStep(step, env)
    expect(code, said).toBe(0)
    expect(log).toMatch(/git push .*gh-pages/)
  })

  it('has the models beside it, and those of the release before for pages that are still open, but no older ones', () => {
    mkdirSync(join(dir, 'live/models'), { recursive: true })
    for (const name of ['boy-0.glb', 'boy-1.glb', 'boy-2.glb']) writeFileSync(join(dir, 'live/models', name), 'before')
    writeFileSync(join(dir, 'live/models.txt'), 'boy-1.glb\nboy-2.glb\n')
    const { code, said } = runStep(step, { LIVE: NEWER, STATUS: 'ahead' })
    expect(code, said).toBe(0)
    expect(readdirSync(join(dir, 'site/models')).sort()).toEqual(['boy-1.glb', 'boy-2.glb'])
    expect(readFileSync(join(dir, 'site/models/boy-2.glb'), 'utf8')).toBe('new')
    expect(readFileSync(join(dir, 'site/index.html'), 'utf8')).toBe('new')
    expect(readFileSync(join(dir, 'site/models.txt'), 'utf8')).toBe('boy-2.glb\n')
  })

  it('stays as it is when an old run is repeated after a newer version went out', () => {
    const { code, said, log } = runStep(step, { LIVE: NEWER, STATUS: 'behind' })
    expect(code, said).toBe(0)
    expect(log).not.toMatch(/git push/)
  })
})

describe('the release', () => {
  const step = script(publish, 'Create or update the release')

  it('appears with the one-file game, without the macOS app, and is the latest', () => {
    const { code, said, log } = runStep(step, { RELEASES: 'v0.88.0 v0.9.0' })
    expect(code, said).toBe(0)
    const created = /gh release create[\s\S]*/.exec(log)?.[0] ?? ''
    expect(created).toMatch(/^gh release create v0\.88\.1 CompulsiveLiving-0\.88\.1\.html --/)
    expect(created).toContain('--latest=true')
    expect(created).toContain(`--target ${SHA}`)
    expect(created).toContain('https://owner.github.io/game/')
    expect(created).toContain('- Longer.')
    expect(created).not.toContain('- old')
  })

  it('of an earlier version does not take the mark of the latest from a newer one', () => {
    expect(runStep(step, { RELEASES: 'v0.88.0 v0.89.0' }).log).toMatch(/gh release create v0\.88\.1 [\s\S]*--latest=false/)
    rmSync(join(dir, 'log'))
    const { log } = runStep(step, { RELEASES: 'v0.88.1 v0.89.0', TAG_AT: SHA })
    expect(log).toMatch(/gh release edit v0\.88\.1 [\s\S]*--latest=false/)
    expect(log).not.toMatch(/release create/)
  })

  it('made from another commit is not overwritten', () => {
    const { code, log } = runStep(step, { RELEASES: 'v0.88.1', TAG_AT: NEWER })
    expect(code).toBe(1)
    expect(log).not.toMatch(/release (create|edit|upload)/)
  })
})

describe('the macOS app', () => {
  it('is asked for once the release is there, unless the release has it', () => {
    const step = script(publish, 'Ask for the macOS app')
    expect(runStep(step, { RELEASES: 'v0.88.1', ASSETS: 'CompulsiveLiving-0.88.1.html' }).log).toMatch(/gh workflow run mac-app\.yml .*tag=v0\.88\.1/)
    rmSync(join(dir, 'log'))
    expect(runStep(step, { RELEASES: 'v0.88.1', ASSETS: 'CompulsiveLiving-0.88.1.html CompulsiveLiving-0.88.1-macOS.zip' }).log).not.toMatch(/workflow run/)
  })

  it('goes to the release of the tag it was built from', () => {
    writeFileSync(join(dir, 'CompulsiveLiving-macOS.zip'), 'zip')
    const { code, said, log } = runStep(script(mac, 'Add the app to the release'), { TAG: 'v0.88.1' })
    expect(code, said).toBe(0)
    expect(log).toBe('gh release upload v0.88.1 CompulsiveLiving-0.88.1-macOS.zip --clobber\n')
  })
})
