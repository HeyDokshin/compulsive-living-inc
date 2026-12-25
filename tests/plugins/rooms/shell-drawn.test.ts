/** The shell of a room as it is handed to the picture. */
import { Mesh, type Object3D } from 'three'
import { describe, expect, it, vi } from 'vitest'
import rooms from '../../../src/plugins/rooms'
import { EVEN, sunlit } from '../../helpers/sunlit'

const FLOOR = 5

function shell(): { root: Object3D; add: ReturnType<typeof vi.fn> } {
  const { g } = sunlit(12, EVEN)
  const add = vi.fn((o: Object3D) => o)
  Object.assign(g.api.render as object, { add })
  Object.assign(g.api.world as object, { pickThrough: () => () => {} })
  g.load(rooms as never)
  const s = { material: 'paint', color: '#ffffff' }
  ;(g.services['rooms:kit'] as { build(spec: object): unknown }).build({
    box: { x0: 0, z0: 0, w: 8, d: 8 },
    floorY: FLOOR,
    height: 3,
    doors: [{ x: 4, z: 7 }],
    windows: [{ x: 3, z: 0 }],
    look: { wall: s, wainscot: { ...s, height: 1 }, floor: s, trim: s, door: s, curtain: s, mat: s },
  })
  return { root: add.mock.calls[0]![0], add }
}

describe('the shell of a room', () => {
  it('is measured on the rolled world: three alone takes windows near the top of the picture for unseen', () => {
    expect(shell().add).toHaveBeenCalledWith(expect.anything(), { cull: true })
  })
  it('has walls that go down into the slab: edges that only meet let the dark through', () => {
    const { root } = shell()
    root.updateMatrixWorld(true)
    // on the outer face of the front wall (z = 7 + its thickness): the foot of the wall and the top of the slab
    let foot = Infinity
    let top = -Infinity
    root.traverse((o) => {
      if (!(o instanceof Mesh)) return
      const p = o.geometry.getAttribute('position')
      for (let i = 0; i < p.count; i++) {
        const [y, z] = [p.getY(i), p.getZ(i)]
        if (Math.abs(z - 7.32) < 1e-3) foot = Math.min(foot, y)
        if (z > 7.34 && y < FLOOR) top = Math.max(top, y)
      }
    })
    expect(top).toBeLessThan(FLOOR)
    expect(foot).toBeLessThan(top)
  })
})
