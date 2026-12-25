/** The engine's own words on the screen in the English game: the pad's hints and letters, the settings, a window's title. */
import { h } from 'preact'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Game } from '../../../src/engine/Game'
import { orQuiet } from '../../../src/engine/headless/quiet'
import { registerStrings, setLocale, t } from '../../../src/engine/i18n/i18n'
import { Input } from '../../../src/engine/input/Input'
import { keyName } from '../../../src/engine/input/keyNames'
import { createUiApi } from '../../../src/engine/plugins/api/ui'
import { SettingsTab } from '../../../src/engine/session/SettingsTab'
import { PadHints } from '../../../src/engine/ui/PadHints'
import { PadKeyboard } from '../../../src/engine/ui/PadKeyboard'
import { UiHost } from '../../../src/engine/ui/UiHost'
import { button, mount, said } from '../../helpers/component'

const RU = /[а-яё]/i

beforeEach(() => setLocale('en'))

describe('what the engine says in English', () => {
  it('the letters on the screen start with the language of the game, and their keys are named in it', () => {
    const field = { value: '', placeholder: '', maxLength: 20 } as HTMLInputElement
    const words = said(h(PadKeyboard, { field, onDone() {} }))
    expect(words).toContain('Q')
    expect(words.filter((w) => RU.test(w) && w !== 'АБВ')).toEqual([]) // (АБВ is the way to the Russian letters)
    setLocale('ru')
    expect(said(h(PadKeyboard, { field, onDone() {} }))).toEqual(expect.arrayContaining(['Й', 'Готово']))
  })

  it('the hints of the gamepad along the bottom of a window', () => {
    const host = new UiHost()
    host.device.value = 'gamepad'
    host.padTabs.value = true
    const hints = () => said(h(PadHints, { host })).join(' ')
    expect(hints()).not.toMatch(RU)
    expect(hints()).toContain('select')
    host.keyboard.value = {} as HTMLInputElement
    expect(hints()).not.toMatch(RU)
    setLocale('ru')
    expect(hints()).toContain('стереть')
  })

  it('names of the keys', () => {
    expect(['Space', 'Mouse0', 'Mouse1', 'Mouse2', 'Backquote'].map(keyName)).toEqual(['Space', 'LMB', 'MMB', 'RMB', '`'])
  })

  it('the page of the keys: what each does, what is pressed for it, and the note under the settings', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {} })
    registerStrings('en', { 'Тест-шаг': 'Test step' })
    const input = new Input()
    input.define('player:up', ['Space'], 'player', 'Тест-шаг')
    input.define('player:down', [], 'player', 'Тест-шаг')
    const tab = mount(SettingsTab, { game: orQuiet({ input, ui: new UiHost() }) as unknown as Game })
    // (a tab is a component: its words are in its props)
    button(tab.render(), t('settings.keys'))()
    const words = said(tab.render())
    expect(words).toContain('Test step')
    expect(words.filter((w) => RU.test(w))).toEqual([])
  })
})

describe('the title of a window', () => {
  const windowOf = (host: UiHost, id: string) => (host.open(id), host.titleOf(host.openWindow!))

  it('is said in the language of the moment: a Russian text, a key, or a title worked out each time', () => {
    registerStrings('ru', { 'test.window': 'Тест-окно' })
    registerStrings('en', { 'test.window': 'Test window', 'Тест-доска': 'Test board' })
    setLocale('ru')
    const host = new UiHost()
    const ui = createUiApi({ game: { ui: host }, owner: 'test', track: (d: unknown) => d, mine: (_: string, id: string) => id } as never).ui
    const component = () => null
    ui.window({ id: 'test:plain', title: 'Тест-доска', component })
    ui.window({ id: 'test:key', title: 'test.window', component })
    ui.window({
      id: 'test:live',
      get title() {
        return t('test.window')
      },
      component,
    })
    const all = () => ['test:plain', 'test:key', 'test:live'].map((id) => windowOf(host, id))
    expect(all()).toEqual(['Тест-доска', 'Тест-окно', 'Тест-окно'])
    setLocale('en')
    expect(all()).toEqual(['Test board', 'Test window', 'Test window'])
  })
})
