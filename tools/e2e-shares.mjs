#!/usr/bin/env node
/**
 * One runner's share of the everyday walks (GitHub only, the "Play" jobs of .github/workflows/test.yml):
 *
 *   node tools/e2e-shares.mjs <browser> <share> <of>
 *
 * Playwright's own `--shard` cuts the list in the order of the files, whatever each walk costs: one
 * runner got three long walks (20 minutes) while another got two shader checks (half a minute), and a
 * pull request waited for the slowest. Here the walks are shared out by how long each took last time
 * (tests/e2e/durations.json, seconds per browser, from a run's log): the longest first, each to the
 * runner with the least so far. A walk nobody has timed yet counts as a long one.
 */
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** Seconds a walk counts for until it is in durations.json. */
const UNTIMED = 300

/**
 * @param {ReadonlyArray<string>} walks keys `file › title`
 * @param {Readonly<Record<string, number>>} seconds
 * @param {number} count how many runners
 * @returns {string[][]} the walks of each runner
 */
export function shares(walks, seconds, count) {
  const cost = (/** @type {string} */ key) => seconds[key] ?? UNTIMED
  const order = [...walks].sort((a, b) => cost(b) - cost(a) || (a < b ? -1 : a > b ? 1 : 0))
  /** @type {string[][]} */
  const out = Array.from({ length: count }, () => [])
  const load = out.map(() => 0)
  for (const key of order) {
    let least = 0
    for (let i = 1; i < count; i++) if ((load[i] ?? 0) < (load[least] ?? 0)) least = i
    out[least]?.push(key)
    load[least] = (load[least] ?? 0) + cost(key)
  }
  return out
}

/**
 * The `--grep` that picks exactly these walks: Playwright matches it against `project file title`.
 * @param {ReadonlyArray<string>} walks
 */
export function grepFor(walks) {
  const plain = (/** @type {string} */ text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return `(?:${walks.map((key) => plain(key.replace(' › ', ' '))).join('|')})$`
}

/**
 * Every walk of a browser, as Playwright lists them.
 * @param {string} browser
 * @returns {string[]}
 */
function listed(browser) {
  const run = spawnSync('npx', ['playwright', 'test', '--list', '--project', browser, '--reporter=json'], { encoding: 'utf8', maxBuffer: 64 << 20 })
  if (run.status !== 0) throw new Error(`playwright --list failed:\n${run.stderr || run.stdout}`)
  /** @type {string[]} */
  const out = []
  const walk = (/** @type {{ specs?: Array<{ title: string; file: string }>; suites?: unknown[] }} */ suite) => {
    for (const spec of suite.specs ?? []) out.push(`${spec.file} › ${spec.title}`)
    for (const inner of suite.suites ?? []) walk(/** @type {Parameters<typeof walk>[0]} */ (inner))
  }
  for (const suite of JSON.parse(run.stdout).suites ?? []) walk(suite)
  return out
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [browser, share, of] = process.argv.slice(2)
  const index = Number(share)
  const count = Number(of)
  if (!browser || !(index >= 1 && index <= count)) {
    console.error('usage: node tools/e2e-shares.mjs <browser> <share> <of>')
    process.exit(2)
  }
  const timed = JSON.parse(readFileSync(new URL('../tests/e2e/durations.json', import.meta.url), 'utf8'))
  const mine = shares(listed(browser), timed[browser] ?? {}, count)[index - 1] ?? []
  console.log(`Share ${index}/${count} (${browser}):\n${mine.map((key) => `  ${key}`).join('\n') || '  nothing'}`)
  if (mine.length === 0) process.exit(0)
  const run = spawnSync('npx', ['playwright', 'test', '--project', browser, '--trace', 'off', '--grep', grepFor(mine)], { stdio: 'inherit' })
  process.exit(run.status ?? 1)
}
