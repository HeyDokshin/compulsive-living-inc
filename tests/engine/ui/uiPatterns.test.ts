import { describe, expect, it } from 'vitest'
import { patternUrl, UI_PATTERNS } from '../../../src/engine/ui/patterns'

describe('ui patterns', () => {
  it('every pattern is a valid, encoded svg tile in its color', () => {
    for (const p of UI_PATTERNS) {
      const url = patternUrl(p, 'rgba(1, 2, 3, .1)')
      expect(url.startsWith('url("data:image/svg+xml,')).toBe(true)
      const svg = decodeURIComponent(url.slice(24, -2))
      expect(svg).toContain('rgba(1, 2, 3, .1)')
      expect(svg).not.toMatch(/"F"/)
      expect(url).not.toMatch(/[#<>]/)
    }
  })
})
