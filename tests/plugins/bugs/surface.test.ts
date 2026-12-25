/** What insects sit on is measured off the drawn thing. */
import { BoxGeometry, CylinderGeometry, SphereGeometry, type BufferGeometry } from 'three'
import { describe, expect, it } from 'vitest'
import { crestAt, crestOf, girthOf, sideAt } from '../../../src/plugins/bugs/surface'

const solid = (...parts: BufferGeometry[]) => {
  const position: number[] = []
  const index: number[] = []
  for (const g of parts) {
    const from = position.length / 3
    position.push(...g.getAttribute('position').array)
    index.push(...Array.from(g.index!.array, (i) => i + from))
  }
  return { position: new Float32Array(position), index: new Uint32Array(index) }
}

describe('what an insect sits on', () => {
  it('a trunk is as thick as it is drawn, not as wide as its boughs', () => {
    const trunk = new CylinderGeometry(0.12, 0.2, 2, 32, 6).translate(0, 1, 0)
    const bough = new BoxGeometry(1.2, 0.3, 0.3).translate(0.9, 1.2, 0)
    const crown = new SphereGeometry(1.5).translate(0, 3.4, 0)
    const g = girthOf(solid(crown, bough, trunk), 0.3, 1.5, 7, 'first')!
    for (const angle of [0, 1, 2.5, 4, -1.2]) {
      expect(sideAt(g, angle, 0.5)).toBeCloseTo(0.18, 2)
      expect(sideAt(g, angle, 1.4)).toBeCloseTo(0.144, 2)
    }
    expect(g.mean).toBeCloseTo(0.164, 2)
  })

  it('a rock is as wide as its farthest side', () => {
    const g = girthOf(solid(new BoxGeometry(1, 0.6, 0.5).translate(0, 0.3, 0), new BoxGeometry(0.2, 0.2, 0.2).translate(0, 0.1, 0)), 0.1, 0.1, 1, 'last')!
    expect(sideAt(g, 0, 0.1)).toBeCloseTo(0.25, 2)
    expect(sideAt(g, Math.PI / 2, 0.1)).toBeCloseTo(0.5, 2)
  })

  it('nothing at that height is nothing to sit on', () => {
    expect(girthOf(solid(new SphereGeometry(0.2)), 1, 2, 4, 'first')).toBeNull()
  })

  it('a flower is highest where its head is, and off its edge as high as the edge', () => {
    const head = new SphereGeometry(0.15, 24, 16).translate(0.1, 0.6, -0.05)
    const stalk = new CylinderGeometry(0.02, 0.02, 0.6).translate(0, 0.3, 0)
    const c = crestOf(solid(stalk, head))!
    expect(c.top.y).toBeCloseTo(0.75, 2)
    expect(Math.hypot(c.top.x - 0.1, c.top.z + 0.05)).toBeLessThan(0.05)
    expect(Math.hypot(c.head.x - 0.1, c.head.z + 0.05)).toBeLessThan(0.03)
    expect(c.head.r).toBeGreaterThan(0.11)
    expect(c.head.r).toBeLessThan(0.17)
    expect(crestAt(c, 0.1, -0.05)).toBeCloseTo(0.75, 1)
    expect(crestAt(c, 0.2, -0.05)).toBeLessThan(0.75)
    expect(crestAt(c, 0.45, 0.4)).toBeGreaterThan(0.6)
  })
})
