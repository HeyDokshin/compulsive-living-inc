/** Every character of the cast shows the same with its face: what one of them can, the others can too. */
import { describe, expect, it } from 'vitest'
import { STILL_MOUTHS } from '../../helpers/parity'
import { modelsOf, PACKS } from '../../helpers/models'

// (a file that lends its movements only has no face)
const CAST = PACKS.flatMap((pack) => modelsOf(pack)).filter((m) => m.skinned?.height)

describe('faces', () => {
  it('there are some to look at', () => {
    expect(CAST.length).toBeGreaterThan(25)
  })

  it('all have eyes the game draws: they turn, widen, and close', () => {
    expect(CAST.filter((m) => !m.skinned!.eyes?.drawn).map((m) => m.id)).toEqual([])
  })

  it('all have a mouth that smiles and droops when shut, drawn or in the shape of the head, but for those named', () => {
    const still = CAST.filter((m) => !m.skinned!.mouth?.drawn && !m.skinned!.mouth?.bends).map((m) => m.id)
    expect(still.sort()).toEqual(Object.keys(STILL_MOUTHS).sort())
  })

  it.each(CAST.map((m) => [m.id, m.skinned!] as const))('%s: the eyes stand apart, the brows over them and the mouth under', (_, s) => {
    const { eyes, mouth } = s
    expect(eyes!.left[0] - eyes!.size[0]).toBeGreaterThan(0)
    expect(eyes!.right[0] + eyes!.size[0]).toBeLessThan(0)
    expect(eyes!.brow.over).toBeGreaterThan(eyes!.size[1])
    expect(mouth!.at[1] + mouth!.wide / 2).toBeLessThan(eyes!.left[1] - eyes!.size[1])
  })
})
