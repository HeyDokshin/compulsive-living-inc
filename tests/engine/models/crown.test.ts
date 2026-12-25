import { describe, expect, it } from 'vitest'
import { CylinderGeometry, SphereGeometry } from 'three'
import { CROWN_CHANNELS, crownField, leafHue } from '../../../src/engine/models/crown'

/** A trunk with a ball of leaves on it; a ring is painted on the leaves in the colour of bark. */
function tree() {
  const trunk = new CylinderGeometry(1.5, 1.8, 10, 24, 20).translate(0, 5, 0)
  const ball = new SphereGeometry(7, 48, 36).translate(0, 16, 0)
  const position: number[] = []
  const normal: number[] = []
  const leafy: number[] = []
  for (const g of [trunk, ball]) {
    const p = g.getAttribute('position')
    const n = g.getAttribute('normal')
    for (let i = 0; i < p.count; i++) {
      position.push(p.getX(i), p.getY(i), p.getZ(i))
      normal.push(n.getX(i), n.getY(i), n.getZ(i))
      const ring = g === ball && p.getX(i) > 5 && Math.abs(Math.hypot(p.getY(i) - 16, p.getZ(i)) - 2) < 0.5
      leafy.push(g === ball && !ring ? 1 : 0)
    }
  }
  return { position, normal, leafy }
}
const CHANNEL = { leaf: 0, up: 1, out: 2, open: 3 }

describe('the crown of a tree', () => {
  const t = tree()
  const crown = crownField(t)(t.position, t.normal)
  const of = (i: number, c: keyof typeof CHANNEL) => crown[i * CROWN_CHANNELS + CHANNEL[c]]!
  const points = t.leafy.map((_, i) => ({ i, x: t.position[i * 3]!, y: t.position[i * 3 + 1]! }))

  it('is leaves all over, rings painted on them in brown too; the trunk is bark', () => {
    const painted = points.filter((p) => p.x > 5 && !t.leafy[p.i])
    expect(painted.length).toBeGreaterThan(5)
    for (const p of painted) expect(of(p.i, 'leaf')).toBeGreaterThan(200)
    for (const p of points.filter((q) => q.y < 7)) expect(of(p.i, 'leaf')).toBeLessThan(10)
  })
  it('faces up on top and not below, and it is darker under there', () => {
    const top = points.reduce((a, b) => (b.y > a.y ? b : a))
    const under = points.find((p) => t.leafy[p.i] && p.y < 10 && Math.abs(p.x) > 2)!
    expect(of(top.i, 'up')).toBeGreaterThan(220)
    expect(of(under.i, 'up')).toBeLessThan(90)
    expect(of(top.i, 'open')).toBeGreaterThan(of(under.i, 'open') + 40)
  })
  it('a tier of a fir looks up, though the cone round it looks aside', () => {
    const flank = [7, 16, 0]
    const aside = crownField(t)(flank, [1, 0, 0])[CHANNEL.up]!
    const tier = crownField(t)(flank, [0.3, 0.95, 0])[CHANNEL.up]!
    expect(aside).toBeLessThan(160)
    expect(tier).toBeGreaterThan(aside + 40)
  })
  it('the light copy of a tree is told by the tree itself, even where it sticks out of it', () => {
    const copy = crownField(t)([0, 24.5, 0, 0, -0.6, 1.9], [0, 1, 0, 0, 0, 1])
    expect(copy[0]).toBeGreaterThan(200)
    expect(copy[CROWN_CHANNELS]).toBeLessThan(10)
  })
  it('nothing to go by: no crown, and no failure', () => {
    expect([...crownField({ position: [], normal: [], leafy: [] })([], [])]).toEqual([])
  })
})

describe('the hue of a leaf', () => {
  it('green, olive and pink are leaves, brown and grey are not', () => {
    expect(leafHue(0.2, 0.2, 0.05)).toBeGreaterThan(0.8)
    expect(leafHue(0.2, 0.4, 0.1)).toBe(1)
    expect(leafHue(0.8, 0.4, 0.6)).toBe(1)
    expect(leafHue(0.3, 0.2, 0.1)).toBe(0)
    expect(leafHue(0.3, 0.3, 0.3)).toBe(0)
  })
})
