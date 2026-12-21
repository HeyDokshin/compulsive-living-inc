import { BufferAttribute, BufferGeometry } from 'three'
import { expect, it } from 'vitest'
import { mergeStill } from '../../../src/engine/models/still'

const corner = () => {
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3))
  g.setAttribute('normal', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3))
  g.setIndex([0, 1, 2])
  return g
}

it('puts things into one geometry, each scaled, leant, turned and moved', () => {
  const g = mergeStill([
    { geo: corner(), at: { x: 5, y: 1, z: 2 }, scale: 2 },
    { geo: corner(), at: { x: 0, y: 0, z: 0, rotY: Math.PI / 2, rotX: -Math.PI / 2 }, scale: 1 },
  ])
  const at = (name: string, i: number) => [0, 1, 2].map((k) => Math.round(g.getAttribute(name).getComponent(i, k) * 1000) / 1000 + 0)
  expect(at('position', 1)).toEqual([7, 1, 2])
  expect(at('position', 2)).toEqual([5, 3, 2])
  expect(at('normal', 0)).toEqual([0, 0, 1])
  // leant back flat, then turned to +x: its top goes to the far side, its face looks up
  expect(at('position', 5)).toEqual([-1, 0, 0])
  expect(at('normal', 3)).toEqual([0, 1, 0])
  expect([...g.index!.array]).toEqual([0, 1, 2, 3, 4, 5])
})
