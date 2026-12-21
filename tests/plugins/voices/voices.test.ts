import { describe, expect, it } from 'vitest'
import { syllableAt } from '../../../src/plugins/voices/babble'

const all = (text: string) => [...text].map((_, i) => syllableAt(text, i)).filter((s) => s !== null)

describe('babble', () => {
  it('says a syllable for every vowel, Russian or Latin', () => {
    expect(all('Капа')).toHaveLength(2)
    expect(all('Hello')).toHaveLength(2)
    expect(all('… 12!')).toHaveLength(0)
  })

  it('starts it as the letter before it sounds', () => {
    expect(all('сапома').map((s) => s.start)).toEqual(['hiss', 'tap', 'hum'])
    expect(all('А')[0]!.start).toBe('none')
  })

  it('falls along a sentence, and rises to the end of a question', () => {
    const says = all('Мама мыла раму дома.').map((s) => s.tone)
    expect(says.at(-1)!).toBeLessThan(says[0]!)
    const asks = all('Мама мыла раму дома?').map((s) => s.tone)
    expect(asks.at(-1)!).toBeGreaterThan(says.at(-1)!)
  })

  it('lingers on the last one of a phrase', () => {
    expect(all('да, нет').map((s) => s.last)).toEqual([true, true])
    expect(all('мама').map((s) => s.last)).toEqual([false, true])
  })
})
