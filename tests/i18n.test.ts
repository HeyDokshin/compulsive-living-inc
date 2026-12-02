import { readFileSync, readdirSync, existsSync } from 'node:fs'
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import { contentTranslations, setLocale, t } from '../src/engine/i18n'
import { interfaceKeys, untranslatedContent } from '../tools/i18n/keys'

const uiFiles = (locale: string) => {
  const files: Record<string, string> = {}
  for (const pack of readdirSync('content')) {
    const p = `content/${pack}/lang/${locale}/ui.json5`
    if (existsSync(p)) files[`/${p}`] = readFileSync(p, 'utf8')
  }
  return files
}

describe('languages', () => {
  it('fills placeholders and falls back to the Russian text', () => {
    setLocale('en', { '/content/x/lang/en/ui.json5': "{ 'Купить: {item}': 'Buy: {item}' }" })
    expect(t('Купить: {item}', { item: 'Apple' })).toBe('Buy: Apple')
    expect(t('Без перевода')).toBe('Без перевода')
    setLocale('ru', {})
    expect(t('Купить: {item}', { item: 'Яблоко' })).toBe('Купить: Яблоко')
  })

  it('reads content translations per registry, by entry id', () => {
    const tr = contentTranslations('en', { '/content/core/lang/en/items.json5': "{ 'core:apple': { name: 'Apple' } }", '/content/core/lang/en/ui.json5': '{}' })
    expect(tr).toEqual([{ pack: 'core', registry: 'items', patch: { 'core:apple': { name: 'Apple' } } }])
    expect(contentTranslations('en', { '/content/collection/lang/en/collection.species.json5': '{}' })[0]!.registry).toBe('collection:species')
  })

  it('has an English text for every interface text in the code', () => {
    const table: Record<string, string> = {}
    for (const raw of Object.values(uiFiles('en'))) Object.assign(table, JSON5.parse(raw))
    const missing = [...interfaceKeys('src')].filter((k) => !(k in table))
    expect(missing).toEqual([])
  })

  it('has English for every content text', () => {
    expect(untranslatedContent('content', 'en')).toEqual([])
  })
})
