/** A speech bubble's text is broken into lines between words. */
import { describe, expect, it } from 'vitest'
import { hangsAt, wrapText } from '../../../src/plugins/emotes/bubble'

describe('speech bubbles', () => {
  it('break lines between words', () => {
    const width = (s: string) => s.length
    expect(wrapText('Привет, Аня! Как дела сегодня?', 14, width)).toEqual(['Привет, Аня!', 'Как дела', 'сегодня?'])
    expect(wrapText('оченьдлинноеслово да', 8, width)).toEqual(['оченьдлинноеслово', 'да'])
    expect(wrapText('  ', 8, width)).toEqual([])
  })

  it('stay in the picture whole, their tail still near the head', () => {
    expect(hangsAt(0, 0.3, 0)).toBe(0.5)
    // a head at the left edge: the bubble’s left end comes to that edge
    const at = -0.8
    const from = hangsAt(at, 0.3, 0)
    expect(at - from * 0.6).toBeCloseTo(-1)
    expect(hangsAt(0.8, 0.3, 0)).toBeCloseTo(1 - from)
    // someone out of the picture takes theirs along; one wider than the picture stays in the middle
    expect(hangsAt(-3, 0.3, 0)).toBeGreaterThan(0)
    expect(hangsAt(0.4, 1.2, 0)).toBe(0.5)
  })
})
