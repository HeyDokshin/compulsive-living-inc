import { readFileSync } from 'node:fs'
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import { outlineMesh, sideProfile } from '../src/plugins/fishing/outline'

const models = JSON5.parse(readFileSync('content/collection/models.json5', 'utf8')) as Array<{ id: string; layers: string[][] }>
const layers = (id: string) => models.find((m) => m.id === `collection:${id}`)!.layers
const area = (m: ReturnType<typeof outlineMesh>) => {
  let s = 0
  for (let t = 0; t < m.index.length; t += 3) {
    const [a, b, c] = [m.index[t]!, m.index[t + 1]!, m.index[t + 2]!]
    const ax = m.position[a * 3]!,
      az = m.position[a * 3 + 2]!
    const cross = (m.position[b * 3]! - ax) * (m.position[c * 3 + 2]! - az) - (m.position[c * 3]! - ax) * (m.position[b * 3 + 2]! - az)
    s += cross / 2
  }
  return s
}

describe('fish shadows', () => {
  it('follow the side outline of the model, tail first', () => {
    // the crucian: a tail fanning out, then a body at its full height up to the snout
    const p = sideProfile(layers('crucian'))
    expect(p).toHaveLength(11)
    expect(p[0]).toBeCloseTo(8 * 0.45) // the tail: fin only, the whole height, flattened
    expect(p[3]).toBe(5)
    expect(Math.max(...p.slice(3))).toBeGreaterThanOrEqual(5)
    expect(p[0]).toBeLessThan(Math.max(...p)) // a tail narrower than the body
  })

  it('differ by fish: a carp is round, a pike long and thin', () => {
    const fat = (id: string) => {
      const p = sideProfile(layers(id))
      return Math.max(...p) / p.length
    }
    expect(fat('carp')).toBeGreaterThan(fat('pike') * 1.4)
    const carp = outlineMesh(sideProfile(layers('carp')), 0.6, 0.05)
    const pike = outlineMesh(sideProfile(layers('pike')), 0.6, 0.05)
    expect(Math.abs(area(carp))).toBeGreaterThan(Math.abs(area(pike)) * 1.15)
  })

  it('never gets wider than long: the seahorse stands upright', () => {
    const m = outlineMesh(sideProfile(layers('seahorse')), 1.3, 0)
    let wide = 0
    for (let v = 2; v < m.position.length; v += 3) wide = Math.max(wide, Math.abs(m.position[v]!) * 2)
    expect(wide).toBeLessThanOrEqual(1.001)
  })

  it('is a sound flat mesh, one unit long, faded at the rim and facing up', () => {
    const m = outlineMesh(sideProfile(layers('salmon')), 0.6, 0.05)
    const n = m.position.length / 3
    for (const i of m.index) expect(i).toBeLessThan(n)
    let minX = Infinity
    let maxX = -Infinity
    for (let v = 0; v < n; v++) {
      minX = Math.min(minX, m.position[v * 3]!)
      maxX = Math.max(maxX, m.position[v * 3]!)
      expect(m.position[v * 3 + 1]).toBe(0)
    }
    expect(minX).toBeCloseTo(-0.55)
    expect(maxX).toBeCloseTo(0.55)
    // the outermost points are fully faded, the middle line solid
    expect(m.alpha[m.alpha.length - 1]).toBe(0)
    expect(m.alpha[2]).toBe(1)
    // every triangle winds the same way: seen from above (+y), all one sign
    const signs = new Set<number>()
    for (let t = 0; t < m.index.length; t += 3) {
      const [a, b, c] = [m.index[t]!, m.index[t + 1]!, m.index[t + 2]!]
      const ax = m.position[a * 3]!,
        az = m.position[a * 3 + 2]!
      const cross = (m.position[b * 3]! - ax) * (m.position[c * 3 + 2]! - az) - (m.position[c * 3]! - ax) * (m.position[b * 3 + 2]! - az)
      if (Math.abs(cross) > 1e-9) signs.add(Math.sign(cross))
    }
    expect([...signs]).toEqual([-1]) // (b − a) × (c − a) points up
    expect(outlineMesh([], 0.6, 0.05).index).toHaveLength(0)
  })
})
