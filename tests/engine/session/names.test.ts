import { describe, expect, it } from 'vitest'
import { MAX_NAME, cleanName, parseSeed } from '../../../src/engine/session/names'

describe('names and seeds', () => {
  it('trims a name, joins its spaces and cuts it to the longest allowed', () => {
    expect(cleanName('  Тихая   бухта ')).toBe('Тихая бухта')
    expect(cleanName('я'.repeat(50))).toHaveLength(MAX_NAME)
    expect(cleanName('   ')).toBe('')
  })
  it('keeps numeric seeds, hashes words, leaves empty to chance', () => {
    expect(parseSeed(' 12345 ')).toBe(12345)
    expect(parseSeed('')).toBeUndefined()
    const a = parseSeed('клубника')
    expect(a).toBe(parseSeed('клубника'))
    expect(a).not.toBe(parseSeed('черника'))
    expect(a).toBeGreaterThanOrEqual(0)
    expect(a).toBeLessThan(2 ** 31)
    expect(parseSeed('99999999999')).toBeLessThan(2 ** 31)
  })
})
