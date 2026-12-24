/** The game's words: one language at a time, with what is missing said in Russian, then by its key. */
import { describe, expect, it } from 'vitest'
import { formatNumber, locale, localeTag, registerStrings, setLocale, t, tn } from '../../../src/engine/i18n/i18n'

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
})
