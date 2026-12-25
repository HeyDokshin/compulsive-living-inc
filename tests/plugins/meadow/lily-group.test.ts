/** A single flower or leaf on the water has leaves round it, and keeps to the round of water it is given. */
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { withLeaves } from '../../../src/plugins/meadow/lilyGroup'

const HALF = 0.58
const disc = (r: number, sides = 8) => new THREE.CylinderGeometry(r, r, 0.04, sides).translate(0, 0.02, 0)

describe('a group of lily leaves', () => {
  it('is one geometry: the middle as it was, and the leaves round it within the round given', () => {
    const middle = disc(0.16)
    const own = Array.from(middle.getAttribute('position').array)
    const leaf = disc(0.19)
    const [vertices, corners] = [own.length / 3 + 4 * leaf.getAttribute('position').count, middle.index!.count + 4 * leaf.index!.count]
    const g = withLeaves(THREE, middle, leaf, 4, HALF)
    const at = g.getAttribute('position')
    expect(at.count).toBe(vertices)
    expect(g.index!.count).toBe(corners)
    expect(Math.max(...Array.from(g.index!.array))).toBe(vertices - 1)
    expect(Array.from(at.array.slice(0, own.length))).toEqual(own)
    for (const name of ['normal', 'uv']) expect(g.getAttribute(name).count).toBe(vertices)
    let far = 0
    for (let i = 0; i < at.count; i++) {
      far = Math.max(far, Math.hypot(at.getX(i), at.getZ(i)))
      // it lies on the water
      expect(at.getY(i)).toBeGreaterThanOrEqual(0)
    }
    expect(far).toBeGreaterThan(0.4)
    expect(far).toBeLessThanOrEqual(HALF + 1e-6)
  })

  it('leaves alone what has no room for them, or wants none', () => {
    const wide = disc(0.5)
    expect(withLeaves(THREE, wide, disc(0.19), 4, HALF)).toBe(wide)
    expect(withLeaves(THREE, wide, disc(0.05), 0, HALF)).toBe(wide)
  })
})
