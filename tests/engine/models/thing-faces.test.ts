import { BoxGeometry } from 'three'
import { expect, it } from 'vitest'
import type { ModelLibrary } from '../../../src/engine/models/ModelLibrary'
import { solidOf } from '../../../src/engine/models/thingFaces'

it('all the parts of a drawn thing come as one, each at its place and size', async () => {
  const box = new BoxGeometry(2, 2, 2)
  const library = {
    rigGeometry: (_id: string, _opts: object, each: (g: BoxGeometry, scale: number, key: string, at: [number, number, number]) => void) => {
      each(box, 0.5, 'a', [0, 0, 0])
      each(box, 0.25, 'b', [3, 1, 0])
    },
    voxelGeometry: (id: string, _palette: undefined, each: (g: BoxGeometry, scale: number) => void) => void (id === 'there' && each(box, 0.5)),
    settled: () => Promise.resolve(),
  } as unknown as ModelLibrary
  const base = { size: [1, 1, 1] as [number, number, number], color: '#ffffff', anchor: 'bottom' as const }
  const rig = (await solidOf(library, { ...base, shape: 'rig', ref: 'any' }))!
  const xs = Array.from(rig.position).filter((_, i) => i % 3 === 0)
  expect([Math.min(...xs), Math.max(...xs)]).toEqual([-0.5, 3.25])
  expect(rig.index.length).toBe(72)
  expect(Math.max(...rig.index)).toBe(rig.position.length / 3 - 1)
  const large = (await solidOf(library, { ...base, shape: 'voxel', ref: 'there', scale: 2 }))!
  expect(Math.max(...large.position)).toBe(2)
  expect(await solidOf(library, { ...base, shape: 'voxel', ref: 'not there' })).toBeNull()
})
