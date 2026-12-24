import { describe, expect, it } from 'vitest'
import { rareItemId } from '../../../src/plugins/decor/index'

describe('rare pieces', () => {
  it('are named after the piece, the variant and the pattern', () => {
    expect(rareItemId('decor:bench', 'mint', 'decor:stars')).toBe('decor:bench_mint_rare_stars')
  })
})
