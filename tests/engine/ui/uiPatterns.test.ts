import { describe, expect, it } from 'vitest'
import { patternCss, patternFor, patternUrl, UI_PATTERNS, waveEdgeCss, waveMask } from '../../../src/engine/ui/patterns'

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

  it('windows keep a stable pattern and the css names them all', () => {
    expect(patternFor('shop:main')).toBe(patternFor('shop:main'))
    expect(new Set(['a', 'b', 'shop', 'phone', 'craft', 'map', 'quests', 'museum'].map(patternFor)).size).toBeGreaterThan(2)
    const css = patternCss('#000', '#fff')
    for (const p of UI_PATTERNS) expect(css).toContain(`[data-pattern='${p}']`)
  })

  it('builds smooth cubic wave masks and 4-edge flowing wave ribbons', () => {
    const mask = waveMask()
    expect(mask.startsWith('url("data:image/svg+xml,')).toBe(true)
    const svg = decodeURIComponent(mask.slice(24, -2))
    expect(svg).toContain('viewBox="0 0 144 144"')
    expect(svg).not.toContain('Q') // smooth cubic Bézier waves, no quadratic cusps

    const edge = waveEdgeCss('ui-edge', '#fffdf8', '#fdf9f0', '#faf1e2', 'ripple', 160, 8)
    const roll = waveEdgeCss('ui-roll', '#fffdf8', '#fdf9f0', '#faf1e2', 'roll', 180, 9)
    const paper = waveEdgeCss('ui-paper', '#fffdf8', '#fdf9f0', '#faf1e2', 'paper', 140, 7)
    for (const side of ['t', 'r', 'b', 'l']) {
      expect(edge).toContain(`--ui-edge-${side}: url("data:image/svg+xml,`)
      expect(roll).toContain(`--ui-roll-${side}: url("data:image/svg+xml,`)
      expect(paper).toContain(`--ui-paper-${side}: url("data:image/svg+xml,`)
    }
  })
})
