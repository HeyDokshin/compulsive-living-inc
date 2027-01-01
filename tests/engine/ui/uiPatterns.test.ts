import { describe, expect, it } from 'vitest'
import { patternUrl, UI_PATTERNS } from '../../../src/engine/ui/patterns'

describe('ui patterns', () => {
  it('every pattern is a valid, encoded svg tile in its color', () => {
    const open = 'url("data:image/svg+xml,'
    expect(UI_PATTERNS.length).toBeGreaterThan(0)
    for (const p of UI_PATTERNS) {
      const url = patternUrl(p, 'rgba(1, 2, 3, .1)')
      expect(url.startsWith(open)).toBe(true)
      expect(url.endsWith('")')).toBe(true)
      const svg = decodeURIComponent(url.slice(open.length, -'")'.length))
      expect(svg).toContain('rgba(1, 2, 3, .1)')
      expect(svg).not.toMatch(/"F"/)
      expect(url).not.toMatch(/[#<>]/)
    }
  })

  it('of stars there are stars alone, the small ones too: a patch has the tile on it once, large enough to see', () => {
    const svg = decodeURIComponent(patternUrl('stars', 'white'))
    expect(svg.match(/<path/g)).toHaveLength(3)
    expect(svg).not.toContain('<circle')
  })
})
