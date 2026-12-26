import { describe, expect, it } from 'vitest'
import type { Box } from '../../../src/plugins/museum/forms'
import { apart, settle } from '../../../src/plugins/museum/lanes'
import { snagsOf } from '../../../src/plugins/museum/snags'
import { swim } from '../../../src/plugins/museum/swim'
import { repoJson5 } from '../../helpers/content'
import { HALL, tenants, touches } from './hall'

/** A box as faces: its sides, two triangles each. */
const block = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
  const position = [x0, x1].flatMap((x) => [y0, y1].flatMap((y) => [z0, z1].flatMap((z) => [x, y, z])))
  // prettier-ignore
  return { position, index: [0, 1, 3, 0, 3, 2, 4, 5, 7, 4, 7, 6, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 3, 7, 1, 7, 5] }
}

describe('what is hard in a tank', () => {
  it('is cut into layers, each as wide as it is there, turned as it stands', () => {
    // a trunk with a crown
    const [trunk, crown] = [block(-0.05, 0.05, 0, 0.4, -0.05, 0.05), block(-0.4, 0.4, 0.4, 0.6, -0.1, 0.1)]
    const both = { position: [...trunk.position, ...crown.position], index: [...trunk.index, ...crown.index.map((i) => i + 8)] }
    const snags = snagsOf(both, { x: 5, y: 1, z: 3, rotY: Math.PI / 2, scale: 2 }).sort((a, b) => a.y0 - b.y0)
    expect(snags[0]).toMatchObject({ x: 5, z: 3, y0: 1 })
    expect(snags[0]!.half + snags[0]!.r).toBeCloseTo(0.1)
    const top = snags.find((s) => s.y0 > 1.85)!
    expect(top.half).toBeCloseTo(0.6)
    expect(top.r).toBeCloseTo(0.2)
    // (a quarter round: it lies along z)
    expect(Math.abs(top.s)).toBeCloseTo(1)
    expect(Math.max(...snags.map((s) => s.y1))).toBeGreaterThanOrEqual(2.2 - 1e-6)
  })
})

/** How far the things of the hall reach, layer by layer (0.2 each from the bed): x0, x1, z0, z1. */
const THINGS: Record<string, Array<[number, number, number, number]>> = {
  'museum:rocks': [
    [-0.51, 0.54, -0.31, 0.38],
    [-0.36, 0.27, -0.29, 0.22],
  ],
  'museum:coral_branch': [
    [-0.06, 0.07, -0.05, 0.07],
    [-0.04, 0.2, -0.14, 0.06],
    [-0.02, 0.38, -0.32, 0.15],
    [-0.09, 0.45, -0.36, 0.16],
  ],
  'museum:coral_fan': [
    [-0.1, 0.1, -0.03, 0.04],
    [-0.32, 0.32, -0.02, 0.05],
    [-0.35, 0.35, -0.01, 0.03],
    [-0.18, 0.18, -0.01, 0.01],
  ],
  'museum:coral_round': [
    [-0.35, 0.4, -0.25, 0.22],
    [-0.29, 0.35, -0.27, 0.16],
  ],
  'museum:anemone': [
    [-0.13, 0.13, -0.13, 0.13],
    [-0.18, 0.18, -0.2, 0.2],
  ],
  'museum:jar': [
    [-0.41, 0.37, -0.33, 0.26],
    [-0.27, 0.4, -0.35, 0.15],
    [-0.14, 0.37, -0.31, 0.06],
  ],
  'museum:driftwood': [
    [-0.7, 0, -0.13, 0.19],
    [-0.5, 0.61, -0.11, 0.29],
    [0.06, 0.61, -0.07, 0.18],
  ],
}
const STANDS = repoJson5<{
  entries: Array<{ id: string; high: number; things: Array<{ model: string; soft?: boolean; at: Array<[number, number, number, number?, number?]> }> }>
}>('content/museum/museum.stands.json5').entries

const hard = (tank: string, box: Box) =>
  STANDS.find((s) => s.id === `museum:${tank}`)!.things.flatMap(({ model, soft, at }) =>
    soft
      ? []
      : at.flatMap(([u, up, v, deg = 0, scale = 1]) => {
          const pond = tank === 'pond'
          const [x, z] = pond ? [box.x0 - 0.03 + v, box.z1 + 0.03 - u] : [box.x0 - 0.03 + u, box.z0 - 0.03 + v]
          const place = { x, y: box.y0 + up - 0.05, z, rotY: (deg * Math.PI) / 180 + (pond ? Math.PI / 2 : 0), scale }
          return THINGS[model]!.flatMap(([x0, x1, z0, z1], n) => snagsOf(block(x0, x1, n * 0.2, n * 0.2 + 0.199, z0, z1), place))
        }),
  )

it.each(
  ['sea', 'pond', 'river'].flatMap(
    (tank) =>
      [
        [tank, 'all', () => false],
        [tank, 'half', (i: number) => i % 2 === 0],
      ] as const,
  ),
)('fish of the %s (%s of them here) go round what stands there and one another, hardly smaller for it', (tank, _, missing) => {
  const { box } = HALL[tank]!
  const all = tenants(tank, missing)
  const snags = hard(tank, box)
  const settled = settle(all, box, snags)
  const met = new Set<number>()
  all.forEach(({ size }, i) => {
    const { lane, share } = settled[i]!
    const s = { at: 0, beat: 0, x: 0, y: 0, z: 0, yaw: 0, bend: 0 }
    for (let time = 0; time < 300; time += 0.2) {
      swim(s, lane, size.long * share, 0.2, time)
      const me = { x: s.x, z: s.z, c: Math.cos(s.yaw), s: -Math.sin(s.yaw) }
      for (const g of snags)
        if (s.y + 0.04 < g.y1 && s.y + size.high * share - 0.04 > g.y0 && apart(me, g, (size.long * share) / 2, g.half) < (size.wide * share) / 2 + g.r)
          met.add(i)
    }
  })
  expect([...met]).toEqual([])
  expect(touches(all, settled, box)).toBe(0)
  expect(settled.reduce((sum, s) => sum + s.share, 0) / all.length).toBeGreaterThan(0.85)
})
