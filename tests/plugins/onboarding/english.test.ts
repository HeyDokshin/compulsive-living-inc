/** The first day's hints on the screen in the English game: the only instructions there are at that moment. */
import { signal } from '@preact/signals'
import { h } from 'preact'
import { describe, expect, it } from 'vitest'
import { setLocale } from '../../../src/engine/i18n/i18n'
import { Overlay } from '../../../src/plugins/onboarding/overlay'
import '../../../src/plugins/onboarding'
import '../../../src/plugins/scenes'
import '../../../src/plugins/shop'
import { said } from '../../helpers/component'

const hints = (device: string) =>
  said(
    h(Overlay, {
      title: signal('Ca$$h'),
      riding: signal(true),
      skip() {},
      shopHint: signal(true),
      edgeRef() {},
      labelRef() {},
      device,
      moveKey: 'W',
      pickupKey: 'F',
      shellPrompt: true,
      practice: true,
      dismiss() {},
      useKey: 'E',
    }),
  ).join(' ')

describe('the hints of the first day', () => {
  for (const device of ['keyboard', 'gamepad', 'touch'])
    it(`are English for an English player (${device})`, () => {
      setLocale('en')
      expect(hints(device)).not.toMatch(/[а-яё]/i)
      expect(hints(device)).toContain('Welcome to the island of “Ca$$h”')
    })

  it('name the keys that are pressed', () => {
    setLocale('en')
    expect(hints('keyboard')).toContain('walk with the keys (W is forward). Click a shell, or press F next to it.')
    expect(hints('keyboard')).toContain('or walk up and press E.')
    setLocale('ru')
    expect(hints('keyboard')).toContain('иди клавишами (W — вперёд). Щёлкни по ракушке или нажми F рядом.')
  })
})
