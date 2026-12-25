#!/usr/bin/env node
/**
 * Russian text left in the code with no English beside it (HEY-124):
 *
 *   node tools/untranslated.mjs            how many, file by file and pack by pack
 *   node tools/untranslated.mjs <file>…    the texts themselves, with their lines (of a pack of content: the texts)
 *   node tools/untranslated.mjs --write    record lower counts (tests/architecture/untranslated.json); more Russian is refused
 *                                          (a list with the marks of a merge, or gone, is compared with the last commit's)
 *
 * A text counts when it has Russian letters, is not in a comment or in a `registerStrings('ru', …)` dictionary, and
 * is not itself a key of an English entry (`'Почтовый ящик': 'Mailbox'`, in a dictionary or in a `*.en.json`). Also counted: numbers and dates
 * formatted for 'ru-RU' whatever the language, and the Russian texts of content/ with no English either in a
 * dictionary or in a file of English under the Russian text (`src/plugins/<plugin>/<what>.en.json`). tests/architecture/i18n-coverage.test.ts holds every file to its
 * recorded count: fewer is fine, more is not.
 */
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import JSON5 from 'json5'

const RUSSIAN = /[\u0400-\u04FF]/

/**
 * Where the `${` opened just before `from` closes: braces counted, quotes and inner templates passed over.
 * @param {string} src
 * @param {number} from
 */
function closing(src, from) {
  let depth = 1
  let i = from
  for (; i < src.length; i++) {
    const c = src.charAt(i)
    if (c === "'" || c === '"') {
      for (i++; i < src.length && src.charAt(i) !== c; i++) if (src.charAt(i) === '\\') i++
    } else if (c === '`') {
      for (i++; i < src.length && src.charAt(i) !== '`'; i++) {
        if (src.charAt(i) === '\\') i++
        else if (src.charAt(i) === '$' && src.charAt(i + 1) === '{') i = closing(src, i + 2)
      }
    } else if (c === '{') depth++
    else if (c === '}' && --depth === 0) break
  }
  return i
}

/**
 * Every text of a source: string literals, templates (whole, with their `${…}`) and bare Russian between tags.
 * Comments are passed over.
 * @param {string} src
 * @returns {Array<{ at: number; end: number; text: string }>}
 */
function texts(src) {
  /** @type {Array<{ at: number; end: number; text: string }>} */
  const out = []
  const n = src.length
  let i = 0
  while (i < n) {
    const c = src.charAt(i)
    const next = src.charAt(i + 1)
    if (c === '/' && next === '/') {
      while (i < n && src.charAt(i) !== '\n') i++
    } else if (c === '/' && next === '*') {
      const end = src.indexOf('*/', i + 2)
      i = end < 0 ? n : end + 2
    } else if (c === "'" || c === '"') {
      let j = i + 1
      let text = ''
      while (j < n && src.charAt(j) !== c) {
        if (src.charAt(j) === '\\') text += src.charAt(++j)
        else text += src.charAt(j)
        j++
      }
      out.push({ at: i, end: j, text })
      i = j + 1
    } else if (c === '`') {
      // a template: its own words are one text, what stands in `${…}` is code again
      let j = i + 1
      let text = ''
      while (j < n && src.charAt(j) !== '`') {
        if (src.charAt(j) === '\\') text += src.charAt(++j)
        else if (src.charAt(j) === '$' && src.charAt(j + 1) === '{') {
          const from = j + 2
          j = closing(src, from)
          for (const inner of texts(src.slice(from, j))) out.push({ at: from + inner.at, end: from + inner.end, text: inner.text })
          j++
          text += '${…}'
          continue
        } else text += src.charAt(j)
        j++
      }
      out.push({ at: i, end: j, text })
      i = j + 1
    } else if (RUSSIAN.test(c)) {
      let j = i
      while (j < n && !/[<>{}'"`\n]/.test(src.charAt(j))) j++
      out.push({ at: i, end: j, text: src.slice(i, j).trim() })
      i = j
    } else i++
  }
  return out.sort((a, b) => a.at - b.at)
}

/**
 * The spans of `registerStrings('<lang>', { … })` dictionaries.
 * @param {string} src
 * @param {'ru' | 'en'} lang
 * @returns {Array<[number, number]>}
 */
function dictionaries(src, lang) {
  const all = texts(src)
  /** @type {Array<[number, number]>} */
  const out = []
  for (const m of src.matchAll(new RegExp(`registerStrings\\(\\s*'${lang}'\\s*,\\s*`, 'g'))) {
    const from = m.index + m[0].length
    let depth = 0
    let i = from
    for (; i < src.length; i++) {
      const inside = all.find((t) => i >= t.at && i <= t.end)
      if (inside) i = inside.end
      else if (src.charAt(i) === '{') depth++
      else if (src.charAt(i) === '}' && --depth === 0) break
    }
    out.push([from, i])
  }
  return out
}

/**
 * English entries of all sources, each with its key: `[key, English]`.
 * @param {ReadonlyArray<{ path: string; text: string }>} sources
 * @returns {Array<[string, string]>}
 */
function englishEntries(sources) {
  /** @type {Array<[string, string]>} */
  const out = []
  for (const { text: src } of sources) {
    const spans = dictionaries(src, 'en')
    if (!spans.length) continue
    const all = texts(src)
    for (const [from, to] of spans) {
      const inside = all.filter((t) => t.at >= from && t.end <= to)
      inside.forEach((key, k) => {
        const value = inside[k + 1]
        if (value && /^\s*:\s*$/.test(src.slice(key.end + 1, value.at))) out.push([key.text, value.text])
      })
      // a key without quotes: `title: 'Shop'`, `Письма: 'Letters'`
      for (const m of src.slice(from, to).matchAll(/(?<![\w$\u0400-\u04FF'"`])([A-Za-z_$\u0400-\u04FF][\w$\u0400-\u04FF]*)\s*:\s*(?=['"`])/g)) {
        const value = inside.find((t) => t.at === from + m.index + m[0].length)
        if (value) out.push([m[1] ?? '', value.text])
      }
    }
  }
  return out
}

/**
 * The keys that have an English entry.
 * @param {ReadonlyArray<{ path: string; text: string }>} sources
 * @returns {Set<string>}
 */
export function englishKeys(sources) {
  return new Set(englishEntries(sources).map(([key]) => key))
}

/**
 * Russian texts of a source that have no English.
 * @param {string} src
 * @param {ReadonlySet<string>} english
 * @returns {Array<{ line: number; text: string }>}
 */
export function untranslated(src, english) {
  // (in the Russian dictionary Russian is at home; in the English one it is a key, which has its English)
  const dicts = [...dictionaries(src, 'ru'), ...dictionaries(src, 'en')]
  return texts(src)
    .filter((t) => RUSSIAN.test(t.text) && !english.has(t.text) && !dicts.some(([from, to]) => t.at >= from && t.at <= to))
    .map((t) => ({ line: src.slice(0, t.at).split('\n').length, text: t.text }))
}

/**
 * How many numbers and dates a source formats for Russia alone.
 * @param {string} src
 */
export function fixedLocales(src) {
  return [...src.matchAll(/toLocale\w*\(\s*['"]ru-RU['"]/g)].length
}

/**
 * The counts of every file that has any, and the English entries under a Russian text.
 * @param {ReadonlyArray<{ path: string; text: string }>} sources
 * @param {ReadonlyArray<{ path: string; text: string }>} [files] files of English under the Russian text (`*.en.json`)
 * @returns {{ texts: Record<string, number>; locales: Record<string, number>; pairs: Array<[string, string]> }}
 */
export function report(sources, files = []) {
  const entries = [...englishEntries(sources), ...files.flatMap(({ text }) => /** @type {Array<[string, string]>} */ (Object.entries(JSON.parse(text))))]
  const english = new Set(entries.map(([key]) => key))
  /** @type {Record<string, number>} */
  const found = {}
  /** @type {Record<string, number>} */
  const locales = {}
  for (const { path, text } of [...sources].sort((a, b) => (a.path < b.path ? -1 : 1))) {
    const count = untranslated(text, english).length
    if (count) found[path] = count
    const fixed = fixedLocales(text)
    if (fixed) locales[path] = fixed
  }
  return { texts: found, locales, pairs: entries.filter(([key]) => RUSSIAN.test(key)) }
}

/**
 * The Russian texts that files of English are keyed by (`<plugin>/<what>.en.json`: `{ "Лопата": "Shovel" }`).
 * @param {ReadonlyArray<{ path: string; text: string }>} files
 * @returns {Set<string>}
 */
export function fileKeys(files) {
  return new Set(files.flatMap(({ text }) => Object.keys(JSON.parse(text))))
}

/**
 * The Russian texts of a pack of content: its string values, however deep (comments, ids and keys are not text).
 * @param {string} pack the JSON5 of the pack
 * @returns {string[]}
 */
export function contentTexts(pack) {
  /** @type {string[]} */
  const out = []
  const walk = (/** @type {unknown} */ value) => {
    if (typeof value === 'string') RUSSIAN.test(value) && out.push(value)
    else if (Array.isArray(value)) value.forEach(walk)
    else if (value && typeof value === 'object') Object.values(value).forEach(walk)
  }
  walk(JSON5.parse(pack))
  return out
}

/**
 * How many texts of each pack have no English, for the packs that have any.
 * @param {ReadonlyArray<{ path: string; text: string }>} packs
 * @param {ReadonlySet<string>} english
 * @returns {Record<string, number>}
 */
export function contentReport(packs, english) {
  /** @type {Record<string, number>} */
  const found = {}
  for (const { path, text } of [...packs].sort((a, b) => (a.path < b.path ? -1 : 1))) {
    const count = contentTexts(text).filter((t) => !english.has(t)).length
    if (count) found[path] = count
  }
  return found
}

/**
 * The recorded counts to compare with: the list as it lies there, or, when a merge left its marks in it or it is
 * gone, the one of the last commit. Null: neither can be read.
 * @param {string} root
 * @param {string} path
 * @returns {{ texts: Record<string, number>; locales: Record<string, number>; content: Record<string, number> } | null}
 */
function recorded(root, path) {
  const committed = () => spawnSync('git', ['show', `HEAD:./${path}`], { cwd: root, encoding: 'utf8' }).stdout
  for (const text of [() => readFileSync(join(root, path), 'utf8'), committed]) {
    try {
      return JSON.parse(text())
    } catch {
      // the next one
    }
  }
  return null
}

const sum = (/** @type {Record<string, number>} */ counts) => Object.values(counts).reduce((a, b) => a + b, 0)

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('..', import.meta.url))
  /** @returns {Array<{ path: string; text: string }>} */
  const read = (/** @type {string} */ dir, /** @type {(name: string) => boolean} */ wanted) =>
    readdirSync(join(root, dir), { recursive: true, encoding: 'utf8' })
      .map((name) => join(root, dir, name))
      .filter((path) => wanted(path) && statSync(path).isFile())
      .sort()
      .map((path) => ({ path: relative(root, path).replaceAll('\\', '/'), text: readFileSync(path, 'utf8') }))
  const sources = read('src', (name) => /\.tsx?$/.test(name) && !name.endsWith('.d.ts'))
  const packs = read('content', (name) => /\.json5?$/.test(name))
  const files = read('src', (name) => name.endsWith('.en.json'))
  const { texts: found, locales } = report(sources, files)
  const everyEnglish = new Set([...englishKeys(sources), ...fileKeys(files)])
  const content = contentReport(packs, everyEnglish)
  const args = process.argv.slice(2)
  if (args[0] === '--write') {
    const list = 'tests/architecture/untranslated.json'
    const now = { texts: found, locales, content }
    const was = recorded(root, list)
    if (!was) {
      console.error(`${list} cannot be read, nor can the last commit's: take one side of the merge (git checkout --ours ${list}), then run this again`)
      process.exit(1)
    }
    let refused = false
    for (const kind of /** @type {const} */ (['texts', 'locales', 'content'])) {
      // a file split in two takes its texts to a new place: that is said aloud, but only a larger sum is refused
      const grown = Object.entries(now[kind]).filter(([path, count]) => count > (was[kind][path] ?? 0))
      for (const [path, count] of grown) console.error(`${kind}: ${path}: ${count} (was ${was[kind][path] ?? 0})`)
      if (sum(now[kind]) <= sum(was[kind])) continue
      refused = true
      console.error(`${kind}: ${sum(now[kind])} in all, ${sum(was[kind])} recorded: give the new ones their English`)
    }
    if (refused) process.exitCode = 1
    else writeFileSync(join(root, list), `${JSON.stringify(now, null, 2)}\n`)
  } else if (args.length) {
    for (const want of args) {
      const source = sources.find((s) => s.path === want.replaceAll('\\', '/'))
      const pack = packs.find((p) => p.path === want.replaceAll('\\', '/'))
      if (pack) for (const text of contentTexts(pack.text)) everyEnglish.has(text) || console.log(`${pack.path}  ${text}`)
      else if (!source) console.error(`no such file under src or content: ${want}`)
      else for (const { line, text } of untranslated(source.text, everyEnglish)) console.log(`${source.path}:${line}  ${text}`)
    }
  } else {
    for (const [path, count] of Object.entries(found).sort((a, b) => b[1] - a[1])) console.log(`${String(count).padStart(4)}  ${path}`)
    for (const [path, count] of Object.entries(content).sort((a, b) => b[1] - a[1])) console.log(`${String(count).padStart(4)}  ${path}`)
    console.log(`\n${sum(found)} Russian texts without English in ${Object.keys(found).length} files; ${sum(locales)} numbers or dates formatted for 'ru-RU'`)
    console.log(`${sum(content)} Russian texts without English in ${Object.keys(content).length} packs of content`)
  }
}
