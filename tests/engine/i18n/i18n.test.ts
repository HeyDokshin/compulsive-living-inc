/** The game's words: one language at a time, with what is missing said in Russian, then by its key. */
import { describe, expect, it } from 'vitest'
import { formatNumber, locale, localeTag, phrase, registerStrings, setLocale, t, tn } from '../../../src/engine/i18n/i18n'

describe('the language of the game', () => {
  it('switches between Russian and English', () => {
    setLocale('ru')
    expect(locale.value).toBe('ru')
    expect(t('menu.settings')).toBe('Настройки')
    setLocale('en')
    expect(t('menu.settings')).toBe('Settings')
  })

  it('puts what it is given into the braces of a line', () => {
    setLocale('en')
    expect(t('settings.quality.now', { label: 'High' })).toBe('now: High')
    registerStrings('en', { 'test.hello': 'Hello, {name}!' })
    expect(t('test.hello', { name: 'Island' })).toBe('Hello, Island!')
  })

  it('a line nobody wrote is its own key', () => {
    setLocale('en')
    expect(t('missing.key')).toBe('missing.key')
  })

  it('writes a number the way the language does', () => {
    setLocale('ru')
    expect(localeTag()).toBe('ru-RU')
    expect(formatNumber(12500)).toBe('12\u00a0500')
    setLocale('en')
    expect(localeTag()).toBe('en-GB')
    expect(formatNumber(12500)).toBe('12,500')
  })

  it('picks the form of a word that goes with a number: three in Russian, two in English', () => {
    registerStrings('ru', { 'test.days.one': '{n} день', 'test.days.few': '{n} дня', 'test.days.many': '{n} дней' })
    registerStrings('en', { 'test.days.one': '{n} day', 'test.days.other': '{n} days' })
    setLocale('ru')
    expect([1, 2, 5, 11, 21, 22, 25].map((n) => tn('test.days', n))).toEqual(['1 день', '2 дня', '5 дней', '11 дней', '21 день', '22 дня', '25 дней'])
    setLocale('en')
    expect([0, 1, 2, 21].map((n) => tn('test.days', n))).toEqual(['0 days', '1 day', '2 days', '21 days'])
  })

  it('a counted line takes other values too, and writes a big number as the language does', () => {
    registerStrings('en', { 'test.left.one': '{n} shell left for {name}', 'test.left.other': '{n} shells left for {name}' })
    setLocale('en')
    expect(tn('test.left', 1200, { name: 'Kapa' })).toBe('1,200 shells left for Kapa')
  })

  it('a form nobody wrote falls back to the general one, then to Russian', () => {
    registerStrings('ru', { 'test.fish.one': '{n} рыба', 'test.fish.other': '{n} рыб' })
    setLocale('ru')
    expect(tn('test.fish', 3)).toBe('3 рыб')
    setLocale('en')
    expect(tn('test.fish', 1)).toBe('1 рыба')
  })

  it('puts a name in as it was typed, dollar signs and all', () => {
    registerStrings('en', { 'test.dollar': '“{name}” is gone', 'test.owed.one': '{n} shell for {name}', 'test.owed.other': '{n} shells for {name}' })
    setLocale('en')
    expect(['Ca$$h', 'a$&b', "$'", '$1'].map((name) => t('test.dollar', { name }))).toEqual([
      '“Ca$$h” is gone',
      '“a$&b” is gone',
      "“$'” is gone",
      '“$1” is gone',
    ])
    expect(tn('test.owed', 2, { name: 'Ca$$h' })).toBe('2 shells for Ca$$h')
  })
})

describe('a text made of parts and kept (a name in a registry, a name of an entity)', () => {
  const bench = () => {
    registerStrings('en', { 'Тест-лавка': 'Test bench', 'тест-мятная': 'mint' })
    return phrase(() => `${t('Тест-лавка')} (${t('тест-мятная')})`)
  }

  it('is kept in Russian whatever the language is when it is made, and said in the language of the moment', () => {
    for (const lang of ['ru', 'en'] as const) {
      setLocale(lang)
      expect(bench()).toBe('Тест-лавка (тест-мятная)')
    }
    setLocale('en')
    expect(t(bench())).toBe('Test bench (mint)')
    setLocale('ru')
    expect(t(bench())).toBe('Тест-лавка (тест-мятная)')
  })

  it('may stand for a key, be a part of another, or put its words in another order', () => {
    registerStrings('ru', { 'test.soup': 'Тест-уха' })
    registerStrings('en', { 'test.soup': 'Test soup', 'Рецепт теста: {name}': '{name} recipe' })
    const soup = phrase(() => t('test.soup'))
    const recipe = phrase(() => t('Рецепт теста: {name}', { name: t(soup) }))
    expect([soup, recipe]).toEqual(['Тест-уха', 'Рецепт теста: Тест-уха'])
    setLocale('en')
    expect([t(soup), t(recipe)]).toEqual(['Test soup', 'Test soup recipe'])
  })

  it('says its own words, also when the same Russian text has another English of its own', () => {
    registerStrings('ru', { 'test.chest': 'Тест-комод' })
    registerStrings('en', { 'test.chest': 'Test sideboard', 'Тест-комод': 'Test chest of drawers', 'Тест-сундук': 'Test trunk' })
    const byKey = phrase(() => t('test.chest'))
    const byText = phrase(() => t('Тест-сундук')) // (its words are its own text: the dictionary says them)
    setLocale('en')
    expect([t(byKey), t(byText)]).toEqual(['Test sideboard', 'Test trunk'])
    setLocale('ru')
    expect([t(byKey), t(byText)]).toEqual(['Тест-комод', 'Тест-сундук'])
  })

  it('a phrase nobody translated stays as it is', () => {
    const name = phrase(() => t('Тест без перевода'))
    setLocale('en')
    expect(t(name)).toBe('Тест без перевода')
  })
})
