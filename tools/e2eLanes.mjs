/**
 * The walks of one browser shared out among runners by how long each takes, not by how many there are
 * (.github/workflows/test.yml, Play). Playwright's own `--shard` counts walks in the order of the files:
 * one runner got twenty minutes of them and another two seconds. Here every walk Playwright lists goes
 * to exactly one lane, longest first, each to the lane with the least so far; a walk tests/e2e/durations.json
 * does not know yet weighs as the middle one. Every runner works the same split out for itself.
 *
 *   node tools/e2eLanes.mjs --project chromium --lane 3/9      run lane 3 of 9 (the build must be there)
 *   node tools/e2eLanes.mjs --project chromium --lane 3/9 --dry  only say what the lane holds
 *   node tools/e2eLanes.mjs --record report.json [...]          write the measured seconds of finished
 *                                                               runs (e2e-results/report.json of each
 *                                                               lane's artifact) into durations.json
 */
import { spawnSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const DURATIONS = fileURLToPath(new URL('../tests/e2e/durations.json', import.meta.url))
const REPORT = 'e2e-results/report.json'
const SEP = ' › '

/**
 * @typedef {{ title: string, file: string, tests?: { projectName: string, status: string, results?: { status: string, duration: number }[] }[] }} Spec
 * @typedef {{ title: string, specs?: Spec[], suites?: Suite[] }} Suite
 */

/**
 * The walks in the output of `playwright test --list`, as `file › title` (no line numbers: they move).
 * @param {string} text
 * @returns {string[]}
 */
export function parseList(text) {
  /** @type {string[]} */
  const ids = []
  for (const line of text.split('\n')) {
    const m = /^\s*\[[^\]]+\] › (.+?):\d+:\d+ › (.+)$/.exec(line)
    if (m) ids.push(m[1] + SEP + m[2])
  }
  return ids
}

/**
 * The weight of a walk nobody has timed yet: the middle one of those timed (0 when there are none).
 * @param {Record<string, number>} seconds
 * @returns {number}
 */
export function fallbackSeconds(seconds) {
  const known = Object.values(seconds).sort((a, b) => a - b)
  return known[Math.floor(known.length / 2)] ?? 0
}

/**
 * Shares `ids` out among `count` lanes: the longest walk first, each to the lane with the least so far.
 * The same input gives the same lanes on every runner. Each lane comes longest walk first.
 * @param {string[]} ids
 * @param {Record<string, number>} seconds
 * @param {number} count at least 1
 * @returns {{ ids: string[], seconds: number }[]}
 */
export function packLanes(ids, seconds, count) {
  const fallback = fallbackSeconds(seconds)
  const weight = (/** @type {string} */ id) => seconds[id] ?? fallback
  const lanes = Array.from({ length: count }, () => ({ ids: /** @type {string[]} */ ([]), seconds: 0 }))
  const order = [...new Set(ids)].sort((a, b) => weight(b) - weight(a) || (a < b ? -1 : 1))
  for (const id of order) {
    let least = lanes[0]
    if (!least) break
    for (const lane of lanes) if (lane.seconds < least.seconds) least = lane
    least.ids.push(id)
    least.seconds += weight(id)
  }
  return lanes
}

/**
 * What a finished run measured, from Playwright's JSON report: `{ project: { id: seconds } }` and the
 * walks that passed only on a second try.
 * @param {{ suites?: Suite[] }} report
 * @returns {{ seconds: Record<string, Record<string, number>>, flaky: string[] }}
 */
export function readReport(report) {
  /** @type {Record<string, Record<string, number>>} */
  const seconds = {}
  /** @type {string[]} */
  const flaky = []
  const visit = (/** @type {Suite} */ suite, /** @type {string[]} */ titles) => {
    for (const spec of suite.specs ?? []) {
      const id = [spec.file, ...titles, spec.title].join(SEP)
      for (const test of spec.tests ?? []) {
        const last = test.results?.at(-1)
        if (!last) continue
        if (test.status === 'flaky') flaky.push(`[${test.projectName}] ${id}`)
        if (last.status !== 'passed' && last.status !== 'skipped') continue
        ;(seconds[test.projectName] ??= {})[id] = last.status === 'skipped' ? 0 : Math.round(last.duration / 1000)
      }
    }
    for (const inner of suite.suites ?? []) visit(inner, [...titles, inner.title])
  }
  // the outer suites are the files themselves: their titles are not part of a walk's name
  for (const file of report.suites ?? []) visit(file, [])
  return { seconds, flaky }
}

/**
 * @param {string[]} args
 * @param {string} name
 */
function option(args, name) {
  const at = args.indexOf(name)
  return at < 0 ? undefined : args[at + 1]
}

/** @param {string[]} files */
function record(files) {
  const all = JSON.parse(readFileSync(DURATIONS, 'utf8'))
  for (const file of files) {
    const { seconds } = readReport(JSON.parse(readFileSync(file, 'utf8')))
    for (const [project, walks] of Object.entries(seconds)) Object.assign((all[project] ??= {}), walks)
  }
  for (const project of Object.keys(all)) all[project] = Object.fromEntries(Object.entries(all[project]).sort(([a], [b]) => (a < b ? -1 : 1)))
  writeFileSync(DURATIONS, JSON.stringify(all, null, 2) + '\n')
}

/**
 * @param {string[]} args
 * @returns {number} the exit code
 */
function run(args) {
  const project = option(args, '--project')
  const [lane = 0, of = 0] = (option(args, '--lane') ?? '').split('/').map(Number)
  if (!project || !(lane >= 1 && lane <= of)) throw new Error('usage: e2eLanes.mjs --project <browser> --lane <n>/<of> [--dry]')

  const listed = spawnSync('npx', ['playwright', 'test', '--list', '--project', project], { encoding: 'utf8' })
  const ids = parseList(listed.stdout ?? '')
  if (listed.status !== 0 || !ids.length) throw new Error(`playwright listed no walks for ${project}:\n${listed.stdout}${listed.stderr}`)

  const seconds = JSON.parse(readFileSync(DURATIONS, 'utf8'))[project] ?? {}
  const mine = packLanes(ids, seconds, of)[lane - 1] ?? { ids: [], seconds: 0 }
  const untimed = mine.ids.filter((id) => !(id in seconds))
  console.log(`Lane ${lane}/${of} of ${project}: ${mine.ids.length} walks, about ${(mine.seconds / 60).toFixed(1)} min`)
  for (const id of mine.ids) console.log(`  ${id}${id in seconds ? '' : '  (not timed yet)'}`)
  if (args.includes('--dry') || !mine.ids.length) return 0

  const list = join(mkdtempSync(join(tmpdir(), 'lane-')), 'walks.txt')
  writeFileSync(list, mine.ids.map((id) => `[${project}]${SEP}${id}`).join('\n') + '\n')
  const played = spawnSync('npx', ['playwright', 'test', '--trace', 'off', '--project', project, '--test-list', list], { stdio: 'inherit' })

  const summary = process.env.GITHUB_STEP_SUMMARY
  if (summary && existsSync(REPORT)) {
    const { flaky } = readReport(JSON.parse(readFileSync(REPORT, 'utf8')))
    const lines = [...flaky.map((id) => `- Passed only on a second try: \`${id}\``), ...untimed.map((id) => `- Not in tests/e2e/durations.json yet: \`${id}\``)]
    if (lines.length) appendFileSync(summary, lines.join('\n') + '\n')
  }
  return played.status ?? 1
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  if (args[0] === '--record') record(args.slice(1))
  else process.exit(run(args))
}
