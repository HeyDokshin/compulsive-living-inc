#!/usr/bin/env node
/**
 * How far apart two runs of `npm run shots` are (HEY-263), in numbers and as a page to look at.
 *
 *   node tools/shots-diff.mjs <before> <after> [--out e2e-results/shots-diff] [--mean 0.05] [--far 0.0005]
 *
 * Of each picture: the mean difference of a colour channel (of 255), the greatest one, and the share of points further than 8 apart.
 * Exits with 1 if a picture is further apart than allowed, or is only in one of the two.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { LOUD, compare, readPng, writePng } from './png.mjs'

function page(rows, dirs) {
  const cell = (src) => (src ? `<a href="${src}"><img loading="lazy" src="${src}"></a>` : '—')
  return `<!doctype html><meta charset="utf-8"><title>Shots: ${rows.filter((r) => r.bad).length} of ${rows.length} apart</title>
<style>body{font:14px system-ui;margin:16px;background:#1b1d1f;color:#eee}table{border-collapse:collapse;width:100%}td,th{padding:6px;text-align:left;vertical-align:top}
img{width:100%;display:block}a{color:inherit}.bad{color:#ff8a70}td:first-child{width:13%}</style>
<table><tr><th>Scene</th><th>Before</th><th>After</th><th>Difference ×${LOUD}</th></tr>
${rows.map((r) => `<tr><td class="${r.bad ? 'bad' : ''}"><b>${r.name}</b><br>${r.text}</td>${[r.before, r.after, r.diff].map((s) => `<td>${cell(s)}</td>`).join('')}</tr>`).join('\n')}
</table><p>${dirs.join(' → ')}</p>`
}

function main(argv) {
  const opts = { out: 'e2e-results/shots-diff', mean: 0.05, far: 0.0005 }
  const dirs = []
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i].replace(/^--/, '')
    if (key === argv[i]) dirs.push(resolve(argv[i]))
    else if (key in opts && argv[i + 1] !== undefined) opts[key] = key === 'out' ? argv[++i] : Number(argv[++i])
    else throw new Error(`there are --${Object.keys(opts).join(' <…>, --')} <…>`)
  }
  if (dirs.length !== 2 || !dirs.every((d) => existsSync(d))) throw new Error('two folders of shots are needed: <before> <after>')
  if (!Number.isFinite(opts.mean) || !Number.isFinite(opts.far)) throw new Error('--mean and --far are numbers')
  const out = resolve(opts.out)
  mkdirSync(out, { recursive: true })
  const lists = dirs.map((d) => new Set(readdirSync(d).filter((f) => f.endsWith('.png'))))
  const names = [...new Set([...lists[0], ...lists[1]])].sort()
  if (!names.length) throw new Error('there are no pictures in them')
  const rows = names.map((file) => {
    const name = file.slice(0, -4)
    const [before, after] = dirs.map((d, i) => lists[i].has(file) && encodeURI(relative(out, resolve(d, file))))
    if (!before || !after) return { name, before, after, bad: true, text: `only ${before ? 'before' : 'after'}` }
    const { size, mean, max, far, picture } = compare(...dirs.map((d) => readPng(readFileSync(resolve(d, file)))))
    if (picture && max) writeFileSync(resolve(out, file), writePng(picture))
    const text = size ?? `mean ${mean.toFixed(4)}, greatest ${max}, far ${(far * 100).toFixed(3)} %`
    return { name, before, after, diff: picture && max ? encodeURI(file) : '', bad: mean > opts.mean || far > opts.far, text }
  })
  for (const r of rows) console.log(`${r.bad ? 'APART' : 'ok   '} ${r.name.padEnd(32)} ${r.text}`)
  writeFileSync(resolve(out, 'index.html'), page(rows, dirs))
  const bad = rows.filter((r) => r.bad).length
  console.log(`${bad ? `${bad} of ${rows.length} are apart` : `all ${rows.length} agree`}: ${resolve(out, 'index.html')}`)
  return bad ? 1 : 0
}

try {
  process.exitCode = main(process.argv.slice(2))
} catch (e) {
  console.error(`shots-diff: ${e.message}`)
  process.exitCode = 2
}
