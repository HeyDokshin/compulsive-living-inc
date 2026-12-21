// The release rule (docs/02-architecture.md §13): every pull request into main is described and becomes
// its own version, tag and release; an old release is never overwritten. A pull request says what it
// changes in a file of its own, `changes/<name>.md` (see changes/README.md); the version and the section
// of CHANGELOG.md are made from those files when it lands on main (`node tools/release.mjs assemble`,
// run by .github/workflows/publish.yml), so two pull requests never meet in the same lines. Raising the
// version and writing the section by hand still passes. `node tools/release.mjs <base ref>` checks the
// working tree against the base branch; the pure parts below are tested in tests/tools/release.test.ts.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/

/**
 * -1, 0 or 1 as `a` is below, equal to or above `b`; null when either is not plain x.y.z.
 * @param {string} a
 * @param {string} b
 * @returns {number | null}
 */
export function compareVersions(a, b) {
  const x = SEMVER.exec(a)
  const y = SEMVER.exec(b)
  if (!x || !y) return null
  for (let i = 1; i <= 3; i++) {
    const d = Number(x[i]) - Number(y[i])
    if (d) return Math.sign(d)
  }
  return 0
}

const BUMPS = ['patch', 'minor', 'major']

/**
 * A file of `changes/`: an optional `bump: patch | minor | major` between `---` lines (patch when left out),
 * then the text that goes under the version's heading. `problem` says what is wrong with it, if anything.
 * @param {string} text
 * @returns {{ bump: string, body: string, problem: string | null }}
 */
export function parseFragment(text) {
  const front = /^---\n([\s\S]*?)\n---\n?/.exec(text)
  const body = (front ? text.slice(front[0].length) : text).trim()
  const line = front ? /^bump:\s*(\S+)\s*$/m.exec(front[1] ?? '') : null
  const bump = line ? (line[1] ?? '') : 'patch'
  if (front && !line) return { bump: 'patch', body, problem: 'has a header without "bump: patch | minor | major"' }
  if (!BUMPS.includes(bump)) return { bump: 'patch', body, problem: `says "bump: ${bump}"; patch, minor or major is meant` }
  if (!body) return { bump, body, problem: 'says nothing about the change' }
  if (/^## /m.test(body)) return { bump, body, problem: 'has a "## " heading; the version heading is added for it, start with "### "' }
  return { bump, body, problem: null }
}

/**
 * The version after `version` when changes of these sizes land together: the largest of them counts.
 * @param {string} version
 * @param {string[]} bumps
 * @returns {string | null}
 */
export function nextVersion(version, bumps) {
  const v = SEMVER.exec(version)
  if (!v) return null
  const [major, minor, patch] = [Number(v[1]), Number(v[2]), Number(v[3])]
  if (bumps.includes('major')) return `${major + 1}.0.0`
  if (bumps.includes('minor')) return `${major}.${minor + 1}.0`
  return `${major}.${minor}.${patch + 1}`
}

/**
 * CHANGELOG.md with a section for `version` put above the newest one.
 * @param {string} changelog
 * @param {string} version
 * @param {string[]} bodies
 * @returns {string}
 */
export function assembleChangelog(changelog, version, bodies) {
  const section = `## ${version}\n\n${bodies.join('\n\n')}\n\n`
  const at = changelog.search(/^## /m)
  return at < 0 ? `${changelog.trimEnd()}\n\n${section}` : changelog.slice(0, at) + section + changelog.slice(at)
}

/**
 * What breaks the release rule, in words for the CI log; empty when the pull request may go in.
 * `added` are the files of `changes/` the pull request brings (name and text); with one, the version stays
 * as on the base branch, without one it is raised and described by hand.
 * @param {{ version: string, lockVersion: string, base: string, changelog: string, added?: Array<{ name: string, text: string }> }} tree
 * @returns {string[]}
 */
export function releaseProblems({ version, lockVersion, base, changelog, added = [] }) {
  const problems = []
  for (const { name, text } of added) {
    const { problem } = parseFragment(text)
    if (problem) problems.push(`changes/${name} ${problem}`)
  }
  if (lockVersion !== version) problems.push(`package-lock.json says ${lockVersion}, package.json ${version}: run npm install`)
  const order = compareVersions(version, base)
  if (order === null) problems.push(`version ${version} (or ${base} on the base branch) is not x.y.z`)
  else if (added.length) {
    if (order !== 0)
      problems.push(
        `version ${version} differs from ${base} on the base branch, and changes/${added[0]?.name} is there: the version is raised on main, leave it as it is`,
      )
    return problems
  } else if (order <= 0)
    problems.push(`version ${version} is not above ${base} on the base branch: describe the change in changes/<name>.md (or raise the version in package.json)`)
  const heading = new RegExp(`^## ${version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`, 'm')
  if (!heading.test(changelog)) problems.push(`CHANGELOG.md has no "## ${version}" section`)
  return problems
}

const CHANGES = 'changes'
const read = (/** @type {string} */ file) => readFileSync(file, 'utf8')

/** The files of `changes/` in the working tree, by name; README.md there explains them and is not one. */
export function fragmentNames() {
  if (!existsSync(CHANGES)) return []
  return readdirSync(CHANGES)
    .filter((name) => name.endsWith('.md') && name !== 'README.md')
    .sort()
}

/**
 * Turns the files of `changes/` into the next version: package.json, package-lock.json, GAME_VERSION,
 * a section of CHANGELOG.md; the files are removed. Returns the version, or null when there was nothing.
 * @returns {string | null}
 */
function assemble() {
  const names = fragmentNames()
  if (!names.length) return null
  const fragments = names.map((name) => ({ name, ...parseFragment(read(`${CHANGES}/${name}`)) }))
  const wrong = fragments.filter((f) => f.problem)
  if (wrong.length) throw new Error(wrong.map((f) => `changes/${f.name} ${f.problem}`).join('\n'))
  const pkg = JSON.parse(read('package.json'))
  const version = nextVersion(
    pkg.version,
    fragments.map((f) => f.bump),
  )
  if (!version) throw new Error(`version ${pkg.version} is not x.y.z`)
  const quoted = (/** @type {string} */ v) => `"version": "${v}"`
  writeFileSync('package.json', read('package.json').replace(quoted(pkg.version), quoted(version)))
  const lock = JSON.parse(read('package-lock.json'))
  lock.version = version
  if (lock.packages?.['']) lock.packages[''].version = version
  writeFileSync('package-lock.json', `${JSON.stringify(lock, null, 2)}\n`)
  const source = 'src/engine/version.ts'
  const next = read(source).replace(/(GAME_VERSION = ')[^']*(')/, `$1${version}$2`)
  if (!next.includes(`'${version}'`)) throw new Error(`${source} has no GAME_VERSION to set`)
  writeFileSync(source, next)
  writeFileSync(
    'CHANGELOG.md',
    assembleChangelog(
      read('CHANGELOG.md'),
      version,
      fragments.map((f) => f.body),
    ),
  )
  for (const name of names) rmSync(`${CHANGES}/${name}`)
  return version
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  if (process.argv[2] === 'assemble') {
    const version = assemble()
    console.log(version ?? '')
    process.exit(0)
  }
  const ref = process.argv[2] ?? 'origin/main'
  const git = (/** @type {string[]} */ ...args) => execFileSync('git', args, { encoding: 'utf8' })
  let before = ''
  try {
    before = execFileSync('git', ['ls-tree', '--name-only', `${ref}:${CHANGES}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  } catch {
    // the base branch has no changes/ yet
  }
  const there = new Set(before.split('\n'))
  const problems = releaseProblems({
    version: JSON.parse(read('package.json')).version,
    lockVersion: JSON.parse(read('package-lock.json')).version,
    base: JSON.parse(git('show', `${ref}:package.json`)).version,
    changelog: read('CHANGELOG.md'),
    added: fragmentNames()
      .filter((name) => !there.has(name))
      .map((name) => ({ name, text: read(`${CHANGES}/${name}`) })),
  })
  for (const p of problems) console.error(`release rule: ${p}`)
  process.exit(problems.length ? 1 : 0)
}
