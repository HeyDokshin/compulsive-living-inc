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
 *
 * A walk that fails gets one more try on GitHub (playwright.config.ts); one that passed only then, and
 * one that is not timed yet, are named in the run's summary. To write the seconds of finished runs into
 * durations.json, pass the `report.json` of their `e2e-*` artifacts:
 *
 *   node tools/e2e-shares.mjs --record <report.json> [...]
 */
import { spawnSync } from 'node:child_process'
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** Seconds a walk counts for until it is in durations.json. */
const UNTIMED = 300

const DURATIONS = new URL('../tests/e2e/durations.json', import.meta.url)
/** Where playwright.config.ts writes what a run measured. */
const REPORT = 'e2e-results/report.json'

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

/**
 * @typedef {{ title: string, file: string, tests?: Array<{ projectName: string, status: string, results?: Array<{ status: string, duration: number }> }> }} Spec
 * @typedef {{ specs?: Spec[], suites?: Suite[] }} Suite
 */

/**
 * What a finished run measured, from Playwright's JSON report: the seconds of every walk that passed
 * (0 for one the browser skips), by browser, and the walks that passed only on a second try.
 * @param {{ suites?: Suite[] }} report
 * @returns {{ seconds: Record<string, Record<string, number>>, secondTry: string[] }}
 */
export function measured(report) {
  /** @type {Record<string, Record<string, number>>} */
  const seconds = {}
  /** @type {string[]} */
  const secondTry = []
  const walk = (/** @type {Suite} */ suite) => {
    for (const spec of suite.specs ?? []) {
      const key = `${spec.file} › ${spec.title}`
      for (const test of spec.tests ?? []) {
        const last = test.results?.at(-1)
        if (!last) continue
        if (test.status === 'flaky') secondTry.push(key)
        if (last.status === 'passed' || last.status === 'skipped')
          (seconds[test.projectName] ??= {})[key] = last.status === 'skipped' ? 0 : Math.round(last.duration / 1000)
      }
    }
    for (const inner of suite.suites ?? []) walk(inner)
  }
  for (const suite of report.suites ?? []) walk(suite)
  return { seconds, secondTry }
}

/**
 * Writes the seconds of finished runs into durations.json.
 * @param {string[]} reports paths of `report.json` files
 */
function record(reports) {
  /** @type {Record<string, Record<string, number>>} */
  const timed = JSON.parse(readFileSync(DURATIONS, 'utf8'))
  for (const path of reports) {
    for (const [browser, walks] of Object.entries(measured(JSON.parse(readFileSync(path, 'utf8'))).seconds)) Object.assign((timed[browser] ??= {}), walks)
  }
  for (const [browser, walks] of Object.entries(timed)) timed[browser] = Object.fromEntries(Object.entries(walks).sort(([a], [b]) => (a < b ? -1 : 1)))
  writeFileSync(DURATIONS, JSON.stringify(timed, null, 2) + '\n')
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === '--record') {
  record(process.argv.slice(3))
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [browser, share, of] = process.argv.slice(2)
  const index = Number(share)
  const count = Number(of)
  if (!browser || !(index >= 1 && index <= count)) {
    console.error('usage: node tools/e2e-shares.mjs <browser> <share> <of> | --record <report.json> [...]')
    process.exit(2)
  }
  /** @type {Record<string, number>} */
  const timed = JSON.parse(readFileSync(DURATIONS, 'utf8'))[browser] ?? {}
  const mine = shares(listed(browser), timed, count)[index - 1] ?? []
  console.log(`Share ${index}/${count} (${browser}):\n${mine.map((key) => `  ${key}`).join('\n') || '  nothing'}`)
  if (mine.length === 0) process.exit(0)
  const run = spawnSync('npx', ['playwright', 'test', '--project', browser, '--trace', 'off', '--grep', grepFor(mine)], { stdio: 'inherit' })
  const summary = process.env.GITHUB_STEP_SUMMARY
  if (summary) {
    const secondTry = existsSync(REPORT) ? measured(JSON.parse(readFileSync(REPORT, 'utf8'))).secondTry : []
    const untimed = mine.filter((key) => !(key in timed))
    const lines = [
      ...secondTry.map((key) => `- Passed only on a second try: \`${key}\``),
      ...untimed.map((key) => `- Not in tests/e2e/durations.json yet: \`${key}\``),
    ]
    if (lines.length) appendFileSync(summary, lines.join('\n') + '\n')
  }
  process.exit(run.status ?? 1)
}
