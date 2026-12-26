/** The game's own small pictures: each can be drawn, and each stands in for the emoji it replaces. */
import { h, render } from 'preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AnyIcon, Words } from '../../../src/engine/ui/Icon'
import { iconFor, ICONS, iconsIn, readPart, type IconName } from '../../../src/engine/ui/iconSet'
import { openPage } from '../../helpers/page'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

describe('our own pictures', () => {
  it('are made of parts that say how they are drawn, inside their square', () => {
    for (const [name, parts] of Object.entries(ICONS)) {
      expect(parts.length, name).toBeGreaterThan(0)
      for (const part of parts) {
        const { fill, line, d } = readPart(part)
        expect(fill !== null || line, `${name}: ${part} is seen`).toBe(true)
        if (fill && fill !== 'ink') expect(fill, name).toMatch(/^#[0-9a-f]{6}$/i)
        expect(d, name).toMatch(/^M ?-?[\d.]/)
        expect(d, name).not.toMatch(/NaN|undefined/)
      }
    }
  })

  it('stand in for emoji, with and without the mark that asks for a coloured one', () => {
    expect([iconFor('shop'), iconFor('🛒'), iconFor('⚙️'), iconFor('⚙'), iconFor('🦄'), iconFor('toString')]).toEqual([
      'shop',
      'shop',
      'gear',
      'gear',
      undefined,
      undefined,
    ])
  })

  it('stand in a text where its emoji were; arrows and strange emoji stay words', () => {
    expect(iconsIn('120 🪙 и ❤️!')).toEqual(['120 ', { icon: 'coin' }, ' и ', { icon: 'heart' }, '!'])
    expect(iconsIn('A → B 🦄')).toEqual(['A → B 🦄'])
  })

  it('or an address of an image, or the emoji itself, whatever an entry has', () => {
    const page = openPage()
    const drawn = (value: string) => {
      render(h(AnyIcon, { value }), page.parent)
      return page.body.childNodes[0]!.localName
    }
    expect(['coin' satisfies IconName, '🪙', 'data:image/png;base64,AA', '🦄'].map(drawn)).toEqual(['svg', 'svg', 'img', 'span'])
    render(h(Words, null, 'Цена 5 🪙'), page.parent)
    expect([page.body.text, page.body.all('svg').length]).toEqual(['Цена 5 ', 1])
    render(null, page.parent)
  })
})
