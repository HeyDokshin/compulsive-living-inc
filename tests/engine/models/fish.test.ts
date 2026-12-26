import { describe, expect, it } from 'vitest'
import { ModelDefSchema } from '../../../src/engine/models/defs'
import { buildFish } from '../../../src/engine/models/fish'
import { repoJson5 } from '../../helpers/content'

const FISH = repoJson5<Array<{ id: string; fish?: unknown }>>('content/collection/models.json5')
  .filter((m) => m.fish)
  .map((m) => ModelDefSchema.parse(m))
type Built = ReturnType<typeof buildFish>

const corners = (g: Built, t: number) => [0, 1, 2].map((k) => g.index[t + k]! * 3) as [number, number, number]
const size = (g: Built) => {
  const [low, high] = [
    [Infinity, Infinity, Infinity],
    [-Infinity, -Infinity, -Infinity],
  ]
  g.position.forEach((v, i) => {
    low[i % 3] = Math.min(low[i % 3]!, v)
    high[i % 3] = Math.max(high[i % 3]!, v)
  })
  return { low, high }
}

it('there are 61 of them', () => expect(FISH).toHaveLength(61))

describe.each(FISH.map((d) => [d.id, d] as const))('%s', (_, def) => {
  const chars = Object.keys(def.palette)
  const near = buildFish(def.fish!, chars)
  const light = buildFish(def.fish!, chars, 0.4)

  it('is no heavier than it may be, its light copy much lighter', () => {
    expect(near.index.length / 3).toBeLessThan(23000)
    expect(light.index.length / 3).toBeLessThan(10500)
    expect(light.index.length).toBeLessThan(near.index.length * 0.75)
  })

  it.each([
    ['near', near],
    ['light', light],
  ])('%s: whole, as big as it says, standing on its middle, its faces outward', (_, g) => {
    expect(g.position.every(Number.isFinite) && g.normal.every(Number.isFinite) && g.tone.every(Number.isFinite)).toBe(true)
    expect(Math.max(...g.colorIndex)).toBeLessThanOrEqual(chars.length)
    expect(Math.min(...g.colorIndex)).toBeGreaterThan(0)
    const { low, high } = size(g)
    for (const k of [0, 1, 2]) {
      const long = high[k]! - low[k]!
      expect(Math.abs(long - def.fish!.size[k]!), `side ${k}`).toBeLessThan(0.09 * Math.max(...def.fish!.size))
      expect(k === 1 ? low[1]! : (low[k]! + high[k]!) / 2).toBeCloseTo(0, 4)
    }
    let away = 0
    for (let t = 0; t < g.index.length; t += 3) {
      const [a, b, c] = corners(g, t)
      const u = [0, 1, 2].map((k) => g.position[b + k]! - g.position[a + k]!)
      const v = [0, 1, 2].map((k) => g.position[c + k]! - g.position[a + k]!)
      const face = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!]
      if (face[0]! * g.normal[a]! + face[1]! * g.normal[a + 1]! + face[2]! * g.normal[a + 2]! < -1e-6) away++
    }
    expect(away / (g.index.length / 3)).toBeLessThan(0.02)
  })
})
