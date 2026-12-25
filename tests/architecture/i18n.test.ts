/**
 * Every text key is there in Russian and in English:
 * - each key registered for one language is registered for the other, with the same `{placeholders}`;
 * - each key the code asks for by name — `t('…')` — is registered;
 * - each key built from a template — t(`settings.${id}`) — has at least one registered key with its prefix.
 * - English given by the Russian text itself — `registerStrings('en', names)` with `names` a JSON file beside the
 *   code, its keys the Russian — is not empty and fills in no `{placeholder}` that the Russian it stands for has not.
 * Read from the sources (no game needed): every `registerStrings('ru' | 'en', …)` anywhere in src/, each of them one
 * of the two kinds (anything else is an error here: a dictionary this file cannot read would go unchecked).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = join(__dirname, '..', '..')

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(name) ? [p] : []
  })
}

const sources = files(join(ROOT, 'src')).map((p) => ({ path: relative(ROOT, p), text: readFileSync(p, 'utf8') }))

/** The object literal right after `registerStrings('xx', ` — up to its matching brace (strings skipped). */
function blockAt(text: string, from: number): string {
  let depth = 0
  let quote = ''
  for (let i = from; i < text.length; i++) {
    const c = text[i]!
    if (quote) {
      if (c === '\\') i++
      else if (c === quote) quote = ''
      continue
    }
    if (c === "'" || c === '"' || c === '`') quote = c
    else if (c === '{') depth++
    else if (c === '}' && --depth === 0) return text.slice(from, i + 1)
  }
  throw new Error('unclosed registerStrings block')
}

type Dict = Map<string, { value: string; where: string }>
const dicts: Record<'ru' | 'en', Dict> = { ru: new Map(), en: new Map() }
const ENTRY = /^\s*(['"])([\w.:-]+)\1\s*:\s*(['"])((?:\\.|(?!\3).)*)\3\s*,?\s*$/gm
/** English by the Russian text: `[russian, english, the JSON file]`. */
const byText: Array<[string, string, string]> = []
let calls = 0
let read = 0
for (const { path, text } of sources) {
  // (the function's own declaration is not a call)
  calls += [...text.matchAll(/\bregisterStrings\(/g)].length - [...text.matchAll(/function registerStrings\(/g)].length
  for (const m of text.matchAll(/registerStrings\(\s*'(ru|en)'\s*,\s*/g)) {
    const from = m.index! + m[0].length
    read++
    if (text[from] === '{') {
      const block = blockAt(text, from)
      for (const e of block.matchAll(ENTRY)) dicts[m[1] as 'ru' | 'en'].set(e[2]!, { value: e[4]!, where: path })
      continue
    }
    // a name: a JSON file imported in this very file, English for the Russian text that is its keys
    const name = /^\w+/.exec(text.slice(from))?.[0]
    const file = name && new RegExp(`import ${name} from '(\\./[\\w./-]+\\.json)'`).exec(text)?.[1]
    if (!file || m[1] !== 'en') throw new Error(`${path}: registerStrings('${m[1]}', ${name ?? '?'}) is neither a literal nor an imported JSON file of English`)
    const json = join(dirname(path), file)
    for (const [ru, en] of Object.entries(JSON.parse(readFileSync(join(ROOT, json), 'utf8')) as Record<string, string>)) byText.push([ru, en, json])
  }
}

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()

describe('translations (ru / en)', () => {
  it('found the dictionaries', () => {
    expect(dicts.ru.size).toBeGreaterThan(50)
    expect(dicts.en.size).toBeGreaterThan(50)
  })

  it('read every dictionary there is', () => {
    expect(read).toBe(calls)
    expect(byText.length).toBeGreaterThan(50)
  })

  it('English given by the Russian text is there, and fills in nothing the Russian does not', () => {
    const empty = byText.filter(([, en]) => !en.trim()).map(([ru, , file]) => `${ru} (${file})`)
    // (the Russian has more: the endings of a word by who speaks — `{a}`, `{sya}` — which English has no use for)
    const unknown = byText.filter(([ru, en]) => placeholders(en).some((name) => !placeholders(ru).includes(name))).map(([ru, , file]) => `${ru} (${file})`)
    expect({ empty, unknown }).toEqual({ empty: [], unknown: [] })
  })

  it('the money of the island has one name in English: whistles', () => {
    const bells = sources.flatMap(({ path, text }) => [...text.matchAll(/(?:\{\w+\}|enough|of) bells\b[^'"\n]*/gi)].map((m) => `${m[0]} (${path})`))
    expect(bells).toEqual([])
  })

  it('every key is in both languages', () => {
    // (a line with a number: English has no forms for few and many, `tn` takes `.other`)
    const form = (k: string) => /\.(few|many)$/.test(k) && dicts.en.has(k.replace(/\w+$/, 'other'))
    const onlyRu = [...dicts.ru.keys()].filter((k) => !dicts.en.has(k) && !form(k)).map((k) => `${k} (${dicts.ru.get(k)!.where})`)
    const onlyEn = [...dicts.en.keys()].filter((k) => !dicts.ru.has(k)).map((k) => `${k} (${dicts.en.get(k)!.where})`)
    expect({ onlyRu, onlyEn }).toEqual({ onlyRu: [], onlyEn: [] })
  })

  it('both languages fill in the same {placeholders}', () => {
    const differ = [...dicts.ru.entries()]
      .filter(([k]) => dicts.en.has(k))
      .filter(([k, ru]) => placeholders(ru.value).join() !== placeholders(dicts.en.get(k)!.value).join())
      .map(([k]) => k)
    expect(differ).toEqual([])
  })

  it('every key the code asks for is registered', () => {
    const missing: string[] = []
    const prefixes: string[] = []
    for (const { path, text } of sources) {
      for (const m of text.matchAll(/\b(?:t|tr)\(\s*'([\w.:-]+)'/g)) if (!dicts.ru.has(m[1]!)) missing.push(`${m[1]} (${path})`)
      for (const m of text.matchAll(/\b(?:t|tr)\(\s*`([\w.:-]*)\$\{/g)) {
        const prefix = m[1]!
        if (![...dicts.ru.keys()].some((k) => k.startsWith(prefix))) prefixes.push(`${prefix}… (${path})`)
      }
    }
    expect({ missing, prefixes }).toEqual({ missing: [], prefixes: [] })
  })
})
