/** What stands up from a head goes under a hat that is over all of it (`soft.tuck`, `covers`), and stands by anything else there. */
import { Box3, BufferAttribute, BufferGeometry, Group, Mesh } from 'three'
import { afterAll, describe, expect, it, vi } from 'vitest'
import type { ModelDef } from '../../../src/engine/models/defs'
import { buildSdfGeometry } from '../../../src/engine/models/sdfBody'
import { cast, mixed, type Actor } from '../../helpers/cast'
import { modelsOf } from '../../helpers/models'

const HATS = modelsOf('worn').filter((m) => m.palette.H)
/** How high a brim goes over the band (voxels). */
const BRIM = 0.8
const worn = ({ id, sdf, palette }: ModelDef) => {
  const { position } = buildSdfGeometry(sdf!, palette, [0, 0, 0])
  // (its crown: a bun on the brim is not under the hat)
  const crown = Array.from({ length: position.length / 3 }, (_, i) => position.slice(i * 3, i * 3 + 3)).filter((p) => p[1]! > BRIM)
  const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(Float32Array.from(crown.flatMap((p) => [...p])), 3))
  const thing = new Group().add(new Mesh(geometry))
  thing.name = id
  return thing
}
const TOP = /^(head_)?soft[01]$/
const tops = (a: Actor) => a.bones.filter((b) => TOP.test(b.name))
/** How far (blocks) the buns or the ears stand out of the hat to a side, or over it. */
const out = (a: Actor, hat: string): number => {
  const room = new Box3().setFromObject(a.view.getObjectByName(hat)!)
  return Math.max(...a.points((bone) => TOP.test(bone)).map((p) => Math.max(p.x - room.max.x, room.min.x - p.x, p.y - room.max.y)))
}

describe('a hat on hair that stands up', () => {
  afterAll(() => void vi.unstubAllGlobals())

  it.each(HATS.map((h) => [h.id, h] as const))('%s', async (id, hat) => {
    const all = await cast(
      ['player:curly', mixed('player:boy', 'player:curly'), 'villagers:ryabinka', 'villagers:zefirka'],
      false,
      1,
      {},
      { part: (slot) => (slot === 'hat' ? worn(hat) : undefined) },
    )
    for (const a of all) {
      a.play(0.1)
      expect(
        tops(a).every((b) => b.scale.x === 1),
        a.id,
      ).toBe(!hat.covers)
      expect(hat.covers ? out(a, id) : 0, a.id).toBeLessThan(0.02)
    }
  })

  it('covers all of the head or none of it: a cap, not a band', () => {
    const covering = HATS.filter((h) => h.covers).map((h) => h.id)
    expect(covering).toEqual(['worn:knit_cap', 'worn:captain_cap', 'worn:chef_hat', 'worn:beret', 'worn:straw_hat'])
  })
})
