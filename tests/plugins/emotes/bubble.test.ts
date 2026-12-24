/** A speech bubble's text is broken into lines between words. */
import { describe, expect, it } from 'vitest'
import { wrapText } from '../../../src/plugins/emotes/bubble'

describe('speech bubbles', () => {
  it('break lines between words', () => {
    const width = (s: string) => s.length
    expect(wrapText('Привет, Аня! Как дела сегодня?', 14, width)).toEqual(['Привет, Аня!', 'Как дела', 'сегодня?'])
    expect(wrapText('оченьдлинноеслово да', 8, width)).toEqual(['оченьдлинноеслово', 'да'])
    expect(wrapText('  ', 8, width)).toEqual([])
  })
})
