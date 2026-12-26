import { BufferAttribute, BufferGeometry } from 'three'
import { expect, it } from 'vitest'
import { mergeBare, mergeStill } from '../../../src/engine/models/still'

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

it('keeps the shape and the colour alone of things drawn with one material, and tells whose each corner is', () => {
  const painted = corner()
  painted.setAttribute('color', new BufferAttribute(new Float32Array(9).fill(0.5), 3))
  painted.setAttribute('gloss', new BufferAttribute(new Float32Array(3), 1))
  const at = { x: 0, y: 0, z: 0 }
  const g = mergeBare([
    { geo: corner(), at, scale: 1, thing: 2 },
    { geo: painted, at, scale: 1, thing: 5 },
    { geo: painted, at: { ...at, paint: '#ff0000' }, scale: 1, thing: 7 },
  ])
  expect(Object.keys(g.attributes).sort()).toEqual(['color', 'normal', 'position', 'thing'])
  expect([...g.getAttribute('thing').array]).toEqual([2, 2, 2, 5, 5, 5, 7, 7, 7])
  // no colour of its own: white; its own; the one it is painted
  expect([0, 3, 6].map((i) => [0, 1, 2].map((k) => g.getAttribute('color').getComponent(i, k)))).toEqual([
    [1, 1, 1],
    [0.5, 0.5, 0.5],
    [1, 0, 0],
  ])
})

it('gives every corner of a bare shape a side it looks to, also where the thing has none of its own (a crystal)', () => {
  const crystal = corner()
  crystal.deleteAttribute('normal')
  const g = mergeBare([
    { geo: corner(), at: { x: 0, y: 0, z: 0 }, scale: 1, thing: 0 },
    { geo: crystal, at: { x: 0, y: 0, z: 0, rotY: Math.PI / 2, paint: '#808080' }, scale: 1, thing: 1 },
  ])
  const normal = g.getAttribute('normal')
  for (let i = 0; i < normal.count; i++) expect(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i))).toBeCloseTo(1)
  expect(normal.getX(3)).toBeCloseTo(1)
})
