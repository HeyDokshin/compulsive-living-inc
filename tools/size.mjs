#!/usr/bin/env node
/**
 * How much the game grew (GitHub only, the "Size" job of .github/workflows/test.yml):
 *
 *   node tools/size.mjs <base dist> <this dist> [warn %]
 *
 * Prints a Markdown table (raw and gzip sizes of each file in both builds) for the pull request's
 * comment and the job summary, and a GitHub warning when dist/index.html grew more than `warn` %
 * (default 5). It never fails the build: growing on purpose is fine, it should only be seen.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const [base, head, warnArg] = process.argv.slice(2)
if (!base || !head) {
  console.error('usage: node tools/size.mjs <base dist> <this dist> [warn %]')
  process.exit(2)
}
const warnAt = Number(warnArg ?? 5)

/** Every file of a build; the models of the site (their names change with what is in them) count as one. */
const sizes = (dir) => {
  const out = new Map()
  if (!existsSync(dir)) return out
  for (const path of readdirSync(dir, { recursive: true })) {
    const p = join(dir, path)
    if (!statSync(p).isFile()) continue
    const bytes = readFileSync(p)
    const name = path.startsWith(join('web', 'models')) ? 'web/models/*' : path
    const sum = out.get(name) ?? { raw: 0, gzip: 0 }
    out.set(name, { raw: sum.raw + bytes.length, gzip: sum.gzip + gzipSync(bytes).length })
  }
  return out
}
const kb = (n) => (n === undefined ? '—' : `${(n / 1024).toFixed(1)} KB`)
const delta = (a, b) => {
  if (a === undefined || b === undefined) return a === undefined ? 'new' : 'gone'
  const d = b - a
  const pct = a ? (d / a) * 100 : 0
  return `${d >= 0 ? '+' : ''}${(d / 1024).toFixed(1)} KB (${pct >= 0 ? '+' : ''}${pct.toFixed(1)} %)`
}

const a = sizes(base)
const b = sizes(head)
const names = [...new Set([...a.keys(), ...b.keys()])].sort((x, y) => (x === 'index.html' ? -1 : y === 'index.html' ? 1 : x.localeCompare(y)))
const rows = names.map(
  (n) =>
    `| \`${n}\` | ${kb(a.get(n)?.raw)} | ${kb(b.get(n)?.raw)} | ${delta(a.get(n)?.raw, b.get(n)?.raw)} | ${kb(b.get(n)?.gzip)} | ${delta(a.get(n)?.gzip, b.get(n)?.gzip)} |`,
)

const ia = a.get('index.html')?.raw
const ib = b.get('index.html')?.raw
const grew = ia && ib ? ((ib - ia) / ia) * 100 : 0
const verdict =
  grew > warnAt
    ? `⚠️ The game file grew by **${grew.toFixed(1)} %** (more than ${warnAt} %). Fine if on purpose — say why in the PR.`
    : `✅ The game file changed by ${grew >= 0 ? '+' : ''}${grew.toFixed(1)} % (warning above ${warnAt} %).`

console.log(
  [
    '<!-- size-report -->',
    '### Size of the build',
    '',
    verdict,
    '',
    '| File | main | this PR | change | gzip | gzip change |',
    '|---|---:|---:|---:|---:|---:|',
    ...rows,
  ].join('\n'),
)
if (grew > warnAt) console.error(`::warning title=Build size::dist/index.html grew by ${grew.toFixed(1)} % (${kb(ia)} → ${kb(ib)})`)
