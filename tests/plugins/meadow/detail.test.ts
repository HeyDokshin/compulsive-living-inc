import * as T from 'three'
import { describe, expect, it } from 'vitest'
import { Detail } from '../../../src/plugins/meadow/detail'

const detail = { pixels: 10, distance: 8, slack: 2 } as never
const three = T as never

/** Plants at these places (x, z), one mesh. */
function plants(places: Array<[number, number]>): T.InstancedMesh {
  const mesh = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshBasicMaterial(), places.length)
  const m = new T.Matrix4()
  places.forEach(([x, z], i) => {
    mesh.setMatrixAt(i, m.makeTranslation(x, 0, z))
    mesh.setColorAt(i, new T.Color(i / 10, 0, 0))
  })
  mesh.computeBoundingSphere()
  return mesh
}

/** The picture: everything with x under 20. */
const inView = (x: number, _y: number, _z: number, r: number) => x - r < 20

describe('what of the meadow is drawn', () => {
  it('leaves out a region that is not in the picture, by the game, not by three', () => {
    const d = new Detail()
    const here = plants([[4, 4]])
    const away = plants([[40, 4]])
    expect(d.add(three, here, undefined, 0, 0, 16)).toBeUndefined()
    d.add(three, away, undefined, 32, 0, 16)
    d.show(true, 20, 4, 4, detail, inView)
    expect([here.visible, away.visible]).toEqual([true, false])
    expect([here.frustumCulled, away.frustumCulled]).toEqual([false, false])
    d.show(false, 20, 4, 4, detail, inView)
    expect(here.visible).toBe(false)
  })
  it('draws the light copy of a region far from the focus, and neither out of the picture', () => {
    const d = new Detail()
    const near = plants([[4, 4]])
    const far = d.add(three, near, new T.BoxGeometry(1, 1, 1) as never, 0, 0, 16)!
    d.show(true, 20, 4, 4, detail, inView)
    expect([near.visible, far.visible]).toEqual([true, false])
    d.show(true, 20, 4, 200, detail, inView)
    expect([near.visible, far.visible]).toEqual([false, true])
    d.show(true, 20, 4, 200, detail, () => false)
    expect([near.visible, far.visible]).toEqual([false, false])
  })
  it('leaves out loose things one by one, and brings them back', () => {
    const d = new Detail()
    const weeds = plants([
      [40, 1],
      [3, 2],
      [50, 3],
      [5, 4],
    ])
    d.loose(weeds)
    d.show(true, 20, 0, 0, detail, inView)
    expect(weeds.count).toBe(2)
    const at = weeds.instanceMatrix.array
    expect([at[12], at[14], at[16 + 12], at[16 + 14]]).toEqual([3, 2, 5, 4])
    expect(weeds.instanceColor!.array[0]).toBeCloseTo(0.1)
    d.show(true, 20, 0, 0, detail, () => true)
    expect(weeds.count).toBe(4)
    expect([at[12], at[2 * 16 + 12]]).toEqual([40, 50])
    d.show(false, 20, 0, 0, detail, () => true)
    expect(weeds.count).toBe(0)
  })
})
