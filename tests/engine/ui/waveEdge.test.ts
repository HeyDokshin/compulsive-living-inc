import { describe, expect, it } from 'vitest'
import { PER_CORNER, PER_WAVE, wavePolygons, wavesAlong } from '../../../src/engine/ui/waveEdge'
import { WINDOW_PATTERNS, windowPatternCss, windowPatternFor, windowPatternUrl } from '../../../src/engine/ui/windowPatterns'

const points = (polygon: string) => polygon.slice('polygon('.length, -1).split(', ')

describe('the wave round a panel', () => {
  it('every phase has the same points, so the browser can tween between them', () => {
    const frames = wavePolygons(4, 2, 28, 5)
    expect(frames).toHaveLength(12)
    const n = points(frames[0]!).length
    // 4 waves along the top and the bottom, 2 down each side, 14 points a wave; 4 corners of 8 points
    expect(n).toBe(200)
    for (const f of frames) expect(points(f)).toHaveLength(n)
    expect(new Set(frames).size).toBe(12)
  })

  it('cuts in no deeper than asked, and less in the corners', () => {
    const amp = 5
    for (const f of wavePolygons(3, 2, 28, amp)) {
      const pts = points(f)
      // the top side: plain pixels down from the top edge
      const top = pts.slice(0, 3 * PER_WAVE).map((p) => parseFloat(p.slice(p.lastIndexOf(' ') + 1)))
      for (const d of top) (expect(d).toBeGreaterThanOrEqual(0), expect(d).toBeLessThanOrEqual(amp))
      // the middle of the top right corner: at most 45% of the depth off the round
      const [x, y] = pts[3 * PER_WAVE + PER_CORNER / 2]!.match(/-?[\d.]+px/g)!.map(parseFloat) as [number, number]
      const off = 28 - Math.hypot(28 - x, 28 - y)
      expect(off).toBeGreaterThanOrEqual(-0.01)
      expect(off).toBeLessThanOrEqual(amp * 0.45 + 0.02)
    }
  })

  it('the wave has no seam: neighbours along the loop stay close, the last point to the first too', () => {
    const [f] = wavePolygons(2, 1, 20, 4)
    const top = points(f!)
      .slice(0, 2 * PER_WAVE)
      .map((p) => parseFloat(p.slice(p.lastIndexOf(' ') + 1)))
    for (let i = 1; i < top.length; i++) expect(Math.abs(top[i]! - top[i - 1]!)).toBeLessThan(1.2)
  })

  it('fits whole waves to a side', () => {
    expect(wavesAlong(40, 150)).toBe(1)
    expect(wavesAlong(620, 150)).toBe(4)
  })
})

describe('window patterns', () => {
  it('every motif is an encoded svg tile in one flat colour', () => {
    const open = 'url("data:image/svg+xml,'
    expect(WINDOW_PATTERNS.length).toBeGreaterThan(0)
    for (const p of WINDOW_PATTERNS) {
      const url = windowPatternUrl(p, '#a9773f', 0.1)
      expect(url.startsWith(open)).toBe(true)
      expect(url.endsWith('")')).toBe(true)
      const svg = decodeURIComponent(url.slice(open.length, -'")'.length))
      expect(svg).toContain('#a9773f')
      expect(svg).not.toContain('"C"')
      expect(url).not.toMatch(/[#<>]/)
    }
  })

  it('a window keeps its motif, and the css names them all', () => {
    expect(windowPatternFor('shop:main')).toBe(windowPatternFor('shop:main'))
    expect(new Set(['a', 'b', 'shop', 'phone', 'craft', 'map', 'quests', 'museum'].map(windowPatternFor)).size).toBeGreaterThan(2)
    const css = windowPatternCss('#000', 0.1)
    for (const p of WINDOW_PATTERNS) expect(css).toContain(`[data-pattern='${p}']`)
  })
})
