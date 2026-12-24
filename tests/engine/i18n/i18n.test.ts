/** The game's words: one language at a time, with what is missing said in Russian, then by its key. */
import { describe, expect, it } from 'vitest'
import { locale, registerStrings, setLocale, t } from '../../../src/engine/i18n/i18n'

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
})
