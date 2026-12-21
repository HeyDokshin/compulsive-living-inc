import { describe, expect, it } from 'vitest'
import type { Entity } from '../../../src/engine/types'
import { pickThing, rayBox, type Box3D, type ThingQuery } from '../../../src/engine/world/pickThing'

const thing = (x: number, z: number, blocker: Entity['blocker'] = { w: 1, d: 1, h: 2 }) => ({ transform: { x, y: 5, z, rotY: 0 }, blocker }) as Entity
const boxOf = (e: Entity, out: Box3D) => {
  const { w = 1, d = 1, h = 3 } = e.blocker!
  const t = e.transform!
  Object.assign(out, { x0: t.x - w / 2, x1: t.x + w / 2, y0: t.y, y1: t.y + h, z0: t.z - d / 2, z1: t.z + d / 2 })
  return true
}
const ask = (over: Partial<ThingQuery> = {}): ThingQuery => ({ within: Infinity, boxOf, wants: () => true, ...over })
// looking down along +x at 45°
const d = { x: Math.SQRT1_2, y: -Math.SQRT1_2, z: 0 }
/** The eye that sees the point in the middle of its picture. */
const eye = (x: number, y: number, z: number) => ({ x: x - d.x * 20, y: y - d.y * 20, z })

describe('pointing at things', () => {
  it('meets a box, misses beside it, and is in it from inside', () => {
    const b = { x0: 0, y0: 0, z0: 0, x1: 1, y1: 1, z1: 1 }
    expect(rayBox({ x: -2, y: 0.5, z: 0.5 }, { x: 1, y: 0, z: 0 }, b)).toBeCloseTo(2)
    expect(rayBox({ x: -2, y: 1.5, z: 0.5 }, { x: 1, y: 0, z: 0 }, b)).toBe(Infinity)
    expect(rayBox({ x: 3, y: 0.5, z: 0.5 }, { x: 1, y: 0, z: 0 }, b)).toBe(Infinity)
    expect(rayBox({ x: 0.5, y: 0.5, z: 0.5 }, { x: 1, y: 0, z: 0 }, b)).toBe(0)
  })

  it('a click on the top of a mailbox means the mailbox, not the grass behind it', () => {
    const box = thing(10.5, 4.5)
    const o = eye(10.5, 6.8, 4.5)
    const grass = (o.y - 5) / Math.SQRT1_2 // where the same ray meets the ground
    expect(Math.floor(o.x + d.x * grass)).toBe(12)
    expect(pickThing([box], o, d, ask({ within: grass }))).toMatchObject({ entity: box, x: 10, z: 4 })
  })

  it('takes the nearest that is of use, and nothing behind the ground', () => {
    const near = thing(10.5, 4.5)
    const far = thing(11.5, 4.5)
    const o = eye(10.5, 6.2, 4.5)
    expect(pickThing([far, near], o, d, ask())?.entity).toBe(near)
    expect(pickThing([near, far], o, d, ask({ wants: (h) => h.entity === far }))?.entity).toBe(far)
    expect(pickThing([near, far], o, d, ask({ within: 5 }))).toBeNull()
  })

  it('goes by the model when it is smaller than its cell', () => {
    const post = thing(10.5, 4.5)
    const fit = (_e: Entity, b: Box3D) => void (b.y1 = 5.5)
    expect(pickThing([post], eye(10, 6.8, 4.5), d, ask())).not.toBeNull()
    expect(pickThing([post], eye(10, 6.8, 4.5), d, ask({ fit }))).toBeNull()
  })

  it('a building is walked up to from its edge, also when its roof is clicked', () => {
    const house = thing(10.5, 10.5, { w: 5, d: 5, h: 5 })
    const hit = pickThing([house], { x: 9.6, y: 30, z: 10.5 }, { x: 0, y: -1, z: 0 }, ask())!
    expect(hit).toMatchObject({ x: 8, z: 10 })
  })

  it('follows the curve of the world', () => {
    const curve = { k: 0.01, center: { x: 0, y: 0, z: 0 }, forward: { x: 1, z: 0 } }
    const post = thing(20.5, 4.5)
    const drop = 0.01 * 20.5 * 20.5
    const o = eye(20.5, 6 - drop, 4.5)
    expect(pickThing([post], o, d, ask())).toBeNull()
    expect(pickThing([post], o, d, ask({ curve }))?.entity).toBe(post)
  })
})
