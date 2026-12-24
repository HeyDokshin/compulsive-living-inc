import { describe, expect, it } from 'vitest'
import { longerAt } from '../../../src/engine/models/MeshLibrary'

describe('a thing drawn longer', () => {
  it('keeps its ends and draws out the middle', () => {
    const part = { from: 0.25, to: 0.75, by: 3 }
    expect([0, 1, 2, 3, 4].map((z) => longerAt(z, 0, 4, part))).toEqual([0, 1, 4, 7, 8])
  })
})
