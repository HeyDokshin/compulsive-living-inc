/** Pieces of a model that turn apart from it: a door of two leaves. */
import { Box3, Mesh, MeshBasicMaterial, type Object3D } from 'three'
import { expect, it } from 'vitest'
import { CutModels, SHUTTERS } from '../../../src/engine/models/CutModels'
import { BoxGeometry } from 'three'
import type { ModelDef } from '../../../src/engine/models/defs'

const def = {
  id: 'a:house',
  palette: { a: '#fff' },
  cut: {
    door: {
      outline: [
        [-1, -2],
        [0, -2],
        [0, 1],
        [-1, 1],
      ],
      level: false,
      from: 1.5,
      to: 2.5,
      hinge: [-1, 0, 2],
      open: [0, 1.2, 0],
      hole: {
        deep: 2,
        wall: '#fff',
        floor: '#840',
        glow: 0,
        sill: 0,
        mouth: [
          [-1, -2],
          [1, -2],
          [1, 1],
          [-1, 1],
        ],
      },
    },
    door2: {
      outline: [
        [0, -2],
        [1, -2],
        [1, 1],
        [0, 1],
      ],
      level: false,
      from: 1.5,
      to: 2.5,
      hinge: [1, 0, 2],
      open: [0, -1.2, 0],
    },
  },
} as unknown as ModelDef
const skin = new MeshBasicMaterial()
const inner = new MeshBasicMaterial()

it('two leaves turn about their own hinges, onto one hollow', () => {
  const cuts = new CutModels()
  const whole = new Mesh(new BoxGeometry(6, 6, 4), skin)
  expect(cuts.apart(def, whole, ['lid', SHUTTERS], inner)).toBe(whole)
  const house = cuts.apart(def, whole, ['door', 'door2'], inner)
  const leaf = house.getObjectByName('door')!
  const other = house.getObjectByName('door2')!
  const span = (o: Object3D) => new Box3().setFromObject(o)
  expect(span(leaf).min.x).toBeCloseTo(-1)
  expect(span(leaf).max.x).toBeCloseTo(0)
  expect(span(other).max.x).toBeCloseTo(1)
  leaf.rotation.y = Math.PI / 2
  // (inwards, on its hinge)
  expect(span(leaf).max.x).toBeLessThan(-0.4)
  expect(span(leaf).min.z).toBeCloseTo(1)
  // the leaves' rooms: neither is walled off from the other
  let deepest = 0
  house.traverse((o) => {
    if (o instanceof Mesh && o.material === inner) deepest = Math.min(deepest, span(o).min.z)
  })
  expect(deepest).toBeCloseTo(-0.5)
  // made once for all houses alike
  expect((cuts.apart(def, whole, ['door2', 'door'], inner).getObjectByName('door') as Mesh).geometry).toBe((leaf as Mesh).geometry)
})
