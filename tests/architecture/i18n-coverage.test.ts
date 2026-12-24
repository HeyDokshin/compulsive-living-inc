/**
 * English coverage (HEY-124): Russian text that sits in the code with no English beside it is counted, file by
 * file, and so is a number or a date formatted for Russia whatever the language. A file may have fewer, never more,
 * and a new file none: `node tools/untranslated.mjs` lists them, `--write` records a lower count.
 */
import { readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { englishKeys, fixedLocales, report, untranslated } from '../../tools/untranslated.mjs'
import { ROOT, SRC, walkTs } from './sources'

const sources = walkTs(SRC).map((path) => ({ path: relative(ROOT, path).replaceAll('\\', '/'), text: readFileSync(path, 'utf8') }))
const allowed = JSON.parse(readFileSync(resolve(ROOT, 'tests/architecture/untranslated.json'), 'utf8')) as {
  texts: Record<string, number>
  locales: Record<string, number>
}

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

  it('counts a number or a date formatted for one country', () => {
    expect(fixedLocales("n.toLocaleString('ru-RU'); d.toLocaleTimeString(\"ru-RU\", {}); n.toLocaleString(t('x.locale'))")).toBe(2)
  })
})

describe('English coverage', () => {
  const now = report(sources)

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
    expect({ texts: now.texts, locales: now.locales }, 'run `node tools/untranslated.mjs --write`').toEqual(allowed)
  })

  it('an English entry under a Russian text fills in the same {placeholders}', () => {
    const fields = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
    const off = now.pairs.filter(([ru, en]) => fields(ru).join() !== fields(en).join()).map(([ru, en]) => `${ru} → ${en}`)
    expect(off).toEqual([])
  })
})
