import { describe, expect, it } from 'vitest'
import { fits, topmost, type Placed } from '../../../src/plugins/decor/layers'

describe('decor layers', () => {
  const p = (layer: Placed['layer'], surface = 0, y = 0): Placed<string> => ({ layer, surface, y, ref: layer })
  it('stacks rugs, furniture, tabletop things and wall pieces', () => {
    expect(fits('floor', [p('rug')]).ok).toBe(true)
    expect(fits('floor', [p('floor')]).ok).toBe(false)
    expect(fits('rug', [p('floor')]).ok).toBe(true)
    expect(fits('rug', [p('rug')]).ok).toBe(false)
    expect(fits('top', [p('floor')]).ok).toBe(false) // a chair has no top
    const table = fits('top', [p('rug'), p('floor', 0.69, 9)])
    expect(table.ok).toBe(true)
    expect(table.on?.surface).toBe(0.69)
    expect(fits('top', [p('floor', 0.69), p('top')]).ok).toBe(false)
    expect(fits('wall', []).ok).toBe(true)
  })
  it('reaches the topmost piece first', () => {
    expect(topmost([p('rug'), p('floor', 0.69), p('top')])?.ref).toBe('top')
    expect(topmost([p('rug'), p('floor')])?.ref).toBe('floor')
  })
})
