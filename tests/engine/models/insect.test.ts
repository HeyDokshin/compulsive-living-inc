import { describe, expect, it } from 'vitest'
import { buildInsect, insectBones, InsectSchema, legBones } from '../../../src/engine/models/insect'
import { colours, insect, INSECTS } from '../../helpers/insects'

const small = InsectSchema.parse({
  size: [20, 10, 14],
  bones: [{ name: 'head', at: [6, 4, 0] }],
  hulls: [
    { key: 'a', from: [-8, 4, 0], to: [5, 4, 0], wide: 4, up: 3 },
    { key: 'b', from: [5, 4, 0], to: [9, 4, 0], wide: 3, up: 2.5, part: 'head' },
  ],
  legs: [{ keys: 'l', points: [[2, 3, 2], [2, 6, 5], [2, 2, 7], [2, 0, 8]], r: [0.5, 0.4, 0.3, 0.2] }], // prettier-ignore
})

describe('an insect built of hulls and tubes', () => {
  const geo = buildInsect(small, ['a', 'b', 'l'])
  const at = (i: number) => [geo.position[i * 3]!, geo.position[i * 3 + 1]!, geo.position[i * 3 + 2]!] as const
  const bonesOf = (i: number) => [0, 1, 2, 3].flatMap((k) => (geo.skinWeight[i * 4 + k]! > 0 ? [geo.bones[geo.skinIndex[i * 4 + k]!]!.name] : []))

  it('stands about its middle, no bigger than it says', () => {
    const count = geo.position.length / 3
    for (let i = 0; i < count; i++) {
      const [x, y, z] = at(i)
      expect(Math.abs(x)).toBeLessThan(small.size[0] / 2 + 0.5)
      expect(y).toBeGreaterThan(-0.5)
      expect(Math.abs(z)).toBeLessThan(small.size[2] / 2 + 1.5)
    }
  })

  it('moves by its bones: the body, the head and each part of a leg by its own', () => {
    expect(geo.bones.map((b) => b.name)).toEqual(expect.arrayContaining(['body', 'head', ...legBones('R', 0), ...legBones('L', 0)]))
    const seen = new Set<string>()
    const count = geo.position.length / 3
    for (let i = 0; i < count; i++) {
      const sum = [0, 1, 2, 3].reduce((s, k) => s + geo.skinWeight[i * 4 + k]!, 0)
      expect(sum).toBeCloseTo(1, 5)
      for (const b of bonesOf(i)) seen.add(b)
      if (at(i)[0] > 7) expect(bonesOf(i)).toEqual(['head'])
    }
    expect(seen).toEqual(new Set(insectBones(small).map((b) => b.name)))
  })
})

describe('every insect of the content', () => {
  it.each(INSECTS)('%s: faces look outward, no loose or broken corner, no more triangles than a tent', (id) => {
    const def = insect(id)
    const full = buildInsect(def, colours(id)).index.length / 3
    // (hairs are lit as what they grow on, whichever way they face)
    for (const h of def.hulls) h.fuzz = []
    const geo = buildInsect(def, colours(id))
    const [p, n] = [geo.position, geo.normal]
    expect(p.every(Number.isFinite) && n.every(Number.isFinite)).toBe(true)
    expect(full).toBeLessThan(9000)
    let away = 0
    let all = 0
    for (let t = 0; t < geo.index.length; t += 3) {
      const [a, b, c] = [geo.index[t]! * 3, geo.index[t + 1]! * 3, geo.index[t + 2]! * 3]
      const u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!)
      const v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!)
      const face = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!]
      const size = Math.hypot(...face)
      if (size < 1e-6) continue
      all += size
      if (face[0]! * (n[a]! + n[b]! + n[c]!) + face[1]! * (n[a + 1]! + n[b + 1]! + n[c + 1]!) + face[2]! * (n[a + 2]! + n[b + 2]! + n[c + 2]!) < 0) away += size
    }
    expect(away / all).toBeLessThan(0.01)
  })
})
