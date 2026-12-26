/**
 * English coverage (HEY-124): Russian text that sits in the code with no English beside it is counted, file by
 * file, and so is a number or a date formatted for Russia whatever the language. A file may have fewer, never more,
 * and a new file none: `node tools/untranslated.mjs` lists them, `--write` records a lower count (and only a lower one).
 */
import { readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { contentReport, contentTexts, englishKeys, fileKeys, fixedLocales, report, untranslated } from '../../tools/untranslated.mjs'
import { ROOT, SRC, walk, walkTs } from './sources'

const sources = walkTs(SRC).map((path) => ({ path: relative(ROOT, path).replaceAll('\\', '/'), text: readFileSync(path, 'utf8') }))
const read = (path: string) => ({ path: relative(ROOT, path).replaceAll('\\', '/'), text: readFileSync(path, 'utf8') })
/** English kept in a file of its own, under the Russian text: `<plugin>/<what>.en.json`. */
const files = walk(SRC, /\.en\.json$/).map(read)
const content = walk(resolve(ROOT, 'content'), /\.json5?$/).map(read)
const allowed = JSON.parse(readFileSync(resolve(ROOT, 'tests/architecture/untranslated.json'), 'utf8')) as {
  texts: Record<string, number>
  locales: Record<string, number>
  content: Record<string, number>
}

/** What the list added up to when this was set. The command above lowers the list; these are lowered now and then, never raised. */
const MOST = { texts: 671, locales: 0, content: 75 }

describe('the scan for Russian left in the code', () => {
  const english = englishKeys([{ path: 'a.ts', text: "registerStrings('en', { 'Почтовый ящик': 'Mailbox', 'shop.title': 'Shop' })" }])

  it('reads the English entries, also those under a Russian text', () => {
    expect([...english].sort()).toEqual(['shop.title', 'Почтовый ящик'])
  })

  it('reads a Russian key written without quotes, and does not count it as text', () => {
    const src = "registerStrings('en', {\n  Письма: 'Letters {n}',\n  новых: 'new',\n})\nconst a = t('Письма')\n"
    const keys = englishKeys([{ path: 'a.ts', text: src }])
    expect([...keys].sort()).toEqual(['Письма', 'новых'])
    expect(untranslated(src, keys)).toEqual([])
    expect(report([{ path: 'a.ts', text: src }]).pairs).toEqual([
      ['Письма', 'Letters {n}'],
      ['новых', 'new'],
    ])
  })

  it('finds text in quotes, in templates and between tags, with its line', () => {
    const found = untranslated("const a = 'Привет'\nconst b = `Лавка · ${n}`\nconst c = <b>Выйти</b>\n", english)
    expect(found.map((f) => [f.line, f.text])).toEqual([
      [1, 'Привет'],
      [2, 'Лавка · ${…}'],
      [3, 'Выйти'],
    ])
  })

  it('looks inside the ${…} of a template: translated calls there are fine, its own words are counted', () => {
    expect(untranslated("const a = `${t('Почтовый ящик')}: ${n} 🪙`\n", english)).toEqual([])
    expect(untranslated("const a = `Писем: ${list.map((l) => `от ${t('Почтовый ящик')}`).join()}`\n", english).map((f) => f.text)).toEqual([
      'Писем: ${…}',
      'от ${…}',
    ])
  })

  it('passes over comments, the Russian dictionary itself and a text that has its English', () => {
    const src = "// Привет\n/* Лавка */\nregisterStrings('ru', { 'shop.title': 'Лавка' })\nconst a = t('Почтовый ящик')\nconst b = 'shop.title'\n"
    expect(untranslated(src, english)).toEqual([])
  })

  it('is not thrown by a quote inside a text or a brace inside the dictionary', () => {
    const src = "registerStrings('ru', { a: 'Цена {n}', b: 'It\\'s — «да»' })\nconst c = 'Д\\'Артаньян'\n"
    expect(untranslated(src, english).map((f) => f.text)).toEqual(["Д'Артаньян"])
  })

  it('takes the English of a file under the Russian text for a text of the code too, and checks its {placeholders}', () => {
    const src = "const a = t('Писем: {n}')\nconst b = 'Выйти'\n"
    const now = report([{ path: 'a.ts', text: src }], [{ path: 'a.en.json', text: '{ "Писем: {n}": "Letters: {n}" }' }])
    expect(now.texts).toEqual({ 'a.ts': 1 })
    expect(now.pairs).toEqual([['Писем: {n}', 'Letters: {n}']])
  })

  it('counts a number or a date formatted for one country', () => {
    expect(fixedLocales("n.toLocaleString('ru-RU'); d.toLocaleTimeString(\"ru-RU\", {}); n.toLocaleString(t('x.locale'))")).toBe(2)
  })
})

describe('the scan for Russian in the content', () => {
  const pack =
    "// Лопата для комментария\n{ items: [{ id: 'core:shovel', name: 'Лопата', tags: ['#core:tools'], lines: ['Копай!', 'dig'], about: { text: 'Для ямок' }, key: 'item.shovel' }] }"

  it('reads the Russian values of a pack, however deep, and neither comments nor ids nor keys', () => {
    expect(contentTexts(pack)).toEqual(['Лопата', 'Копай!', 'Для ямок'])
  })

  it('reads the Russian texts that an English file is keyed by', () => {
    expect([...fileKeys([{ path: 'a.en.json', text: '{ "Лопата": "Shovel", "Копай!": "Dig!" }' }])].sort()).toEqual(['Копай!', 'Лопата'])
  })

  it('counts, pack by pack, the texts with no English in the code or in a file', () => {
    const english = new Set(['Лопата'])
    expect(
      contentReport(
        [
          { path: 'content/b.json5', text: "{ a: 'Лопата' }" },
          { path: 'content/a.json5', text: pack },
        ],
        english,
      ),
    ).toEqual({ 'content/a.json5': 2 })
  })
})

describe('English coverage', () => {
  const now = report(sources, files)
  const packs = contentReport(content, new Set([...englishKeys(sources), ...fileKeys(files)]))

  it('no pack of content has more Russian without English than it had', () => {
    const grown = Object.entries(packs)
      .filter(([path, count]) => count > (allowed.content[path] ?? 0))
      .map(([path, count]) => `${path}: ${count} (was ${allowed.content[path] ?? 0})`)
    expect(grown, 'put the English under the Russian text in `<plugin>/<what>.en.json`; `node tools/untranslated.mjs <pack>` lists them').toEqual([])
  })

  it('no file has more Russian without English than it had', () => {
    const grown = Object.entries(now.texts)
      .filter(([path, count]) => count > (allowed.texts[path] ?? 0))
      .map(([path, count]) => `${path}: ${count} (was ${allowed.texts[path] ?? 0})`)
    expect(grown, 'give the new text a key in both languages; `node tools/untranslated.mjs <file>` lists them').toEqual([])
  })

  it('no file formats more numbers or dates for Russia alone than it did', () => {
    const grown = Object.entries(now.locales)
      .filter(([path, count]) => count > (allowed.locales[path] ?? 0))
      .map(([path, count]) => `${path}: ${count} (was ${allowed.locales[path] ?? 0})`)
    expect(grown, "take the locale from the dictionary: t('….numLocale')").toEqual([])
  })

  it('the recorded counts are the present ones: what was translated stays translated', () => {
    expect(
      { texts: now.texts, locales: now.locales, content: packs },
      'fewer than recorded: run `node tools/untranslated.mjs --write`; more: give the new texts their English',
    ).toEqual(allowed)
  })

  it('the list itself does not grow, by hand either', () => {
    for (const kind of ['texts', 'locales', 'content'] as const) {
      const total = Object.values(allowed[kind]).reduce((a, b) => a + b, 0)
      expect(total, kind).toBeLessThanOrEqual(MOST[kind])
    }
  })

  it('an English entry under a Russian text fills in the same {placeholders}', () => {
    // ({a} and {sya} are the endings of the speaker's gender: English does without them)
    const fields = (s: string) =>
      [...s.matchAll(/\{(\w+)\}/g)]
        .map((m) => m[1])
        .filter((f) => f !== 'a' && f !== 'sya')
        .sort()
    const off = now.pairs.filter(([ru, en]) => fields(ru).join() !== fields(en).join()).map(([ru, en]) => `${ru} → ${en}`)
    expect(off).toEqual([])
  })

  it('gives a Russian text one English: the dictionary is one for all, and the last to come would win', () => {
    const said = new Map<string, Set<string>>()
    for (const [ru, en] of now.pairs) said.set(ru, (said.get(ru) ?? new Set()).add(en))
    expect([...said].filter(([, en]) => en.size > 1).map(([ru, en]) => `${ru} → ${[...en].join(' / ')}`)).toEqual([])
  })
})
