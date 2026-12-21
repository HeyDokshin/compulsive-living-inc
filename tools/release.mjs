// The release rule (docs/02-architecture.md §13): every pull request into main raises the version in
// package.json and describes it in CHANGELOG.md, so every merge is its own tag and release and an
// old release is never overwritten. `node tools/release.mjs <base ref>` checks the working tree
// against the base branch; the pure check below is tested in tests/tools/release.test.ts.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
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

/**
 * What breaks the release rule, in words for the CI log; empty when the pull request may go in.
 * @param {{ version: string, lockVersion: string, base: string, changelog: string }} tree
 * @returns {string[]}
 */
export function releaseProblems({ version, lockVersion, base, changelog }) {
  const problems = []
  const order = compareVersions(version, base)
  if (order === null) problems.push(`version ${version} (or ${base} on the base branch) is not x.y.z`)
  else if (order <= 0) problems.push(`version ${version} is not above ${base} on the base branch: raise it in package.json`)
  if (lockVersion !== version) problems.push(`package-lock.json says ${lockVersion}, package.json ${version}: run npm install`)
  const heading = new RegExp(`^## ${version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`, 'm')
  if (!heading.test(changelog)) problems.push(`CHANGELOG.md has no "## ${version}" section`)
  return problems
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const ref = process.argv[2] ?? 'origin/main'
  const read = (/** @type {string} */ file) => readFileSync(file, 'utf8')
  const problems = releaseProblems({
    version: JSON.parse(read('package.json')).version,
    lockVersion: JSON.parse(read('package-lock.json')).version,
    base: JSON.parse(execFileSync('git', ['show', `${ref}:package.json`], { encoding: 'utf8' })).version,
    changelog: read('CHANGELOG.md'),
  })
  for (const p of problems) console.error(`release rule: ${p}`)
  process.exit(problems.length ? 1 : 0)
}
