import { describe, expect, it } from 'vitest'
import { WATER_POND, WATER_RIVER, waterKindAt } from '../../../src/plugins/terrain/gen'

describe('water kinds', () => {
  it('tells rivers, ponds and the sea apart', () => {
    const land = new Uint8Array([0, 1, 1, 1])
    const river = new Uint8Array([0, WATER_RIVER, WATER_POND, 0])
    expect(waterKindAt({ land, river }, 0)).toBe('sea')
    expect(waterKindAt({ land, river }, 1)).toBe('river')
    expect(waterKindAt({ land, river }, 2)).toBe('pond')
  })
})
