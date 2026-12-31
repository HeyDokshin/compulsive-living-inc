/** Every character of the cast shows the same with its face: what one of them can, the others can too. */
import { describe, expect, it } from 'vitest'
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

  it('all have a mouth that smiles and droops when shut, drawn or in the shape of the head', () => {
    expect(CAST.filter((m) => !m.skinned!.mouth?.drawn && !m.skinned!.mouth?.bends).map((m) => m.id)).toEqual([])
  })

  it('a smile in the shape of the head goes up no steeper than its skin can: past that the lip folds over itself', () => {
    /** The widest smile over a calm mouth (`skinFace.ts`), and how much of the way to its corner it may go up. */
    const [SMILE, STEEP] = [0.45, 0.4]
    const slope = ({ by, glad, wide }: { by: number; glad: number; wide: number }) => (by * glad * SMILE) / wide
    const bent = CAST.flatMap(({ id, skinned }) => (skinned!.mouth!.bends ? [{ id, up: slope(skinned!.mouth!.bends) }] : []))
    expect(bent.length).toBeGreaterThan(5)
    expect(bent.filter(({ up }) => up >= STEEP)).toEqual([])
  })

  it('teeth hang inside the open mouth, not over it: it is wider than they are and starts above their foot', () => {
    const toothed = CAST.filter((m) => m.skinned!.mouth?.teeth)
    expect(toothed.map((m) => m.id)).toContain('workshops:lukyan')
    for (const { skinned } of toothed) {
      const { at, wide, teeth } = skinned!.mouth!
      expect(teeth!.wide).toBeLessThan(wide * 0.6)
      expect(teeth!.to).toBeLessThan(at[1])
      // (a word opens it about a third of its half width deep)
      expect(at[1] - teeth!.to).toBeLessThan(wide * 0.35)
    }
  })

  it.each(CAST.map((m) => [m.id, m.skinned!] as const))('%s: the eyes stand apart, the brows over them and the mouth under', (_, s) => {
    const { eyes, mouth } = s
    expect(eyes!.left[0] - eyes!.size[0]).toBeGreaterThan(0)
    expect(eyes!.right[0] + eyes!.size[0]).toBeLessThan(0)
    expect(eyes!.brow.over).toBeGreaterThan(eyes!.size[1])
    expect(mouth!.at[1] + mouth!.wide / 2).toBeLessThan(eyes!.left[1] - eyes!.size[1])
  })
})
