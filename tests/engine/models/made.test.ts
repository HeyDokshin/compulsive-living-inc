/** Made things: every shape a closed solid turned the right way out, sized as written, of the materials it names. */
import { describe, expect, it } from 'vitest'
import {
  boundsOf,
  buildMade,
  facesOf,
  finishOf,
  keysOf,
  MadeSchema,
  MATERIALS,
  type MadeBuild,
  type MadeGroup,
  type MadeOf,
} from '../../../src/engine/models/made'
import { filled } from '../../../src/engine/models/solid'
import type { GeometryData } from '../../../src/engine/models/voxelModel'
import { HARD_SURFACES } from '../../../src/engine/render/hardSurfaces'

const OF = { w: 'wood', b: 'brass', g: 'glass', c: 'cloth' } as const
const CHARS = Object.keys(OF)
const build = (shapes: unknown[], opts: Partial<MadeBuild> = {}, more: object = {}): MadeGroup[] =>
  buildMade(MadeSchema.parse({ of: OF, shapes, ...more }), { chars: CHARS, ...opts })
const one = (shape: object, opts?: Partial<MadeBuild>) => build([{ key: 'w', ...shape }], opts)[0]!.data
const triangles = (d: GeometryData) => d.index.length / 3

/** The room it takes up: over nothing only where its faces look outward. */
function volume(d: GeometryData): number {
  let v = 0
  for (let i = 0; i < d.index.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => d.position.slice(d.index[i + k]! * 3, d.index[i + k]! * 3 + 3) as [number, number, number])
    v += (a![0] * (b![1] * c![2] - b![2] * c![1]) + a![1] * (b![2] * c![0] - b![0] * c![2]) + a![2] * (b![0] * c![1] - b![1] * c![0])) / 6
  }
  return v
}
/** Sides of triangles that no other triangle continues (corners in one spot are one). */
function holes(d: GeometryData): number {
  const name = (i: number) =>
    d.position
      .slice(i * 3, i * 3 + 3)
      .map((v) => Math.round(v * 500))
      .join()
  const open = new Map<string, number>()
  for (let i = 0; i < d.index.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const [a, b] = [name(d.index[i + k]!), name(d.index[i + ((k + 1) % 3)]!)]
      if (a === b) continue
      const back = open.get(`${b}|${a}`) ?? 0
      if (back > 0) open.set(`${b}|${a}`, back - 1)
      else open.set(`${a}|${b}`, (open.get(`${a}|${b}`) ?? 0) + 1)
    }
  return [...open.values()].reduce((a, b) => a + b, 0)
}

const SHAPES: Record<string, { shape: object; room: number }> = {
  'a board': { shape: { is: 'board', from: [-6, 8, 2], to: [6, 8, 2], size: [4, 1], uneven: 0 }, room: 48 },
  'a leg that tapers and leans': { shape: { is: 'board', from: [0, 0, 0], to: [3, 10, 2], size: [2, 2], end: [1, 1] }, room: 24.8 },
  'a bent rail': { shape: { is: 'board', from: [-6, 8, 2], to: [6, 8, 2], size: [2, 1], bend: [0, 2, 0] }, room: 24 },
  'a turned leg': {
    shape: {
      is: 'turned',
      at: [0, 0, 0],
      profile: [
        [1, 0],
        [1, 4],
        [2, 4],
        [2, 6],
      ],
    },
    room: Math.PI * (4 + 8),
  },
  'a hollow pot': {
    shape: {
      is: 'turned',
      at: [0, 0, 0],
      profile: [
        [3, 0],
        [4, 6],
        [3.4, 6],
        [2.6, 1],
      ],
    },
    room: 86,
  },
  'a square lantern': {
    shape: {
      is: 'turned',
      at: [0, 0, 0],
      sides: 4,
      flat: true,
      edge: 0,
      profile: [
        [2, 0],
        [2, 5],
      ],
    },
    room: 40,
  },
  'a fluted ball': {
    shape: {
      is: 'turned',
      at: [0, 0, 0],
      smooth: true,
      ribs: { count: 8, depth: 0.12 },
      profile: [
        [0, 0],
        [3, 1.5],
        [3, 3.5],
        [0, 5],
      ],
    },
    room: 90,
  },
  'a handle': {
    shape: {
      is: 'tube',
      r: 0.5,
      path: [
        [-3, 0, 0],
        [-2, 3, 0],
        [2, 3, 0],
        [3, 0, 0],
      ],
    },
    room: 7.6,
  },
  'a hoop': {
    shape: {
      is: 'tube',
      r: 0.4,
      closed: true,
      path: [
        [4, 0, 0],
        [0, 0, 4],
        [-4, 1, 0],
        [0, 0, -4],
      ],
    },
    room: 12,
  },
  'a cushion': { shape: { is: 'cushion', at: [0, 5, 0], size: [12, 3, 10] }, room: 320 },
  'a round-topped panel': { shape: { is: 'panel', at: [0, 0, 0], size: [8, 10], round: [0.5, 0.5, 4, 4], thick: 2, edge: 0 }, room: 146 },
  'an arrow': {
    shape: {
      is: 'panel',
      at: [0, 0, 0],
      thick: 1,
      edge: 0,
      outline: [
        [0, 0],
        [6, 0],
        [6, -2],
        [10, 2],
        [6, 6],
        [6, 4],
        [0, 4],
        [2, 2],
      ],
    },
    room: 36,
  },
}

describe('the shapes of made things', () => {
  it.each(Object.entries(SHAPES))('%s is whole, right side out and as big as written', (_, { shape, room }) => {
    const d = one(shape)
    expect(volume(d) / room).toBeGreaterThan(0.86)
    expect(volume(d) / room).toBeLessThan(1.08)
    expect(holes(d)).toBe(0)
    for (let i = 0; i < d.normal.length; i += 3) expect(Math.hypot(...d.normal.slice(i, i + 3))).toBeCloseTo(1, 4)
  })

  it.each(Object.entries(SHAPES))('%s stays right side out in a mirror, and turned', (_, { shape, room }) => {
    const both = one({ ...shape, mirror: 'x' })
    expect(volume(both) / (room * 2)).toBeGreaterThan(0.86)
    const [turned] = build([{ is: 'group', at: [3, 1, 2], turn: [20, 130, -40], shapes: [{ key: 'w', ...shape }] }])
    expect(volume(turned!.data) / room).toBeGreaterThan(0.86)
  })

  it('takes the edges off a board: the light rolls over them, and that costs few triangles', () => {
    const d = one(SHAPES['a board']!.shape)
    expect(triangles(d)).toBe(44)
    // every corner still faces one of the six ways: what lies between them is the rounding
    for (let i = 0; i < d.normal.length; i += 3) expect(Math.max(...d.normal.slice(i, i + 3).map(Math.abs))).toBeCloseTo(1, 2)
  })

  it('runs the grain along the board whichever way it lies, and never twice the same', () => {
    const [a, b] = [
      [-6, 8, 0],
      [0, 0, 0],
    ].map((from) => one({ is: 'board', from, to: from[0] ? [6, 8, 0] : [0, 12, 0], size: [3, 1] }))
    for (const d of [a!, b!]) {
      const along = d.own.at.filter((_, i) => i % 3 === 0)
      expect(Math.max(...along) - Math.min(...along)).toBeCloseTo(12, 1)
      expect(new Set(d.kind)).toEqual(new Set([HARD_SURFACES['wood-x']]))
    }
    const [row] = build([{ is: 'board', key: 'w', from: [0, 0, 0], to: [8, 0, 0], size: [2, 1], repeat: { count: 3, step: [0, 0, 2.3] } }])
    expect(new Set(row!.data.tone).size).toBe(3)
    expect(new Set(row!.data.own.at.filter((_, i) => i % (24 * 3) === 0)).size).toBe(3)
  })

  it('is the same thing every time it is built', () => {
    const shape = [{ is: 'board', key: 'w', from: [0, 0, 0], to: [8, 0, 0], size: [2, 1], repeat: { count: 5, step: [0, 0, 2.3] } }]
    expect(build(shape)).toEqual(build(shape))
  })

  it('stands a ring of legs round the middle', () => {
    const [d] = build([{ is: 'board', key: 'w', from: [5, 0, 0], to: [1, 10, 0], size: [1, 1], repeat: { count: 3, turn: 120 } }])
    const { min, max } = boundsOf([d!])
    expect(min[1]).toBeCloseTo(0, 0)
    expect(max[0]).toBeGreaterThan(5)
    expect(min[2]).toBeLessThan(-4)
    expect(max[2]).toBeGreaterThan(4)
  })

  it('hangs cloth with stitched strips, curls the corner of a paper and folds a leaf', () => {
    const corners = [
      [0, 8, 0],
      [8, 8, 0],
      [8, 0, 0],
      [0, 0, 0],
    ]
    const [cloth] = build([{ is: 'sheet', strips: 'cwc', corners }])
    expect(new Set(cloth!.data.colorIndex)).toEqual(new Set([1, 4]))
    expect(cloth!.data.seam.some((s, i) => i % 2 === 0 && s > 0)).toBe(true)
    const deep = (curl: number[]) => boundsOf(build([{ is: 'sheet', strips: 'c', corners, curl, thickness: 0.05 }])).max[2]
    expect(deep([0, 0, 0, 0])).toBeLessThan(0.05)
    expect(deep([0, 0, 2, 0])).toBeCloseTo(2, 1)
    const { min, max } = boundsOf(build([{ is: 'leaf', key: 'c', at: [0, 0, 0], length: 6, width: 2, yaw: 90 }]))
    expect(max[2] - min[2]).toBeGreaterThan(4)
  })
})

describe('what a made thing is of', () => {
  it('wants a material for every colour it uses', () => {
    const shape = { is: 'board', key: 'x', from: [0, 0, 0], to: [8, 0, 0], size: [2, 1] }
    expect(MadeSchema.safeParse({ of: OF, shapes: [shape] }).error?.issues[0]?.message).toBe('what is "x" made of?')
    expect(MadeSchema.safeParse({ of: { ...OF, x: 'wood' }, shapes: [shape] }).success).toBe(true)
    expect(MadeSchema.safeParse({ of: OF, parts: { door: { at: [0, 0, 0], on: 'wall', shapes: [] } } }).success).toBe(false)
  })

  it('knows a surface or a finish for every material', () => {
    const hard = (Object.keys(MATERIALS) as MadeOf[]).filter((of) => finishOf(of) === 'hard')
    expect(hard.filter((of) => !(MATERIALS[of] in HARD_SURFACES))).toEqual([])
  })

  it('puts metal and glass into groups of their own, and all but glass together for quick graphics', () => {
    const shapes = ['w', 'b', 'g'].map((key) => ({ is: 'turned', key, at: [0, 0, 0], profile: [[1, 0], [1, 2]] })) // prettier-ignore
    expect(build(shapes).map((g) => g.finish)).toEqual(['hard', 'metal', 'glass'])
    expect(build(shapes, { merged: true }).map((g) => g.finish)).toEqual(['hard', 'glass'])
  })

  it('keeps parts that turn apart, drawn about their own points, or puts them all in one where they stand', () => {
    const flag = { at: [4, 6, 0], shapes: [{ is: 'board', key: 'w', from: [0, 0, 0], to: [0, 4, 0], size: [1, 0.5], uneven: 0 }] }
    const post = { is: 'board', key: 'w', from: [0, 0, 0], to: [0, 8, 0], size: [2, 2] }
    const whole = build([post], {}, { parts: { flag } })
    expect(whole).toHaveLength(1)
    expect(boundsOf(whole).max[1]).toBeCloseTo(10, 5)
    const lying = build([], {}, { parts: { flag: { ...flag, turn: [-90, 0, 0] } } })
    expect(boundsOf(lying).min[2]).toBeCloseTo(-4, 5)
    const apart = build([post], { parts: true }, { parts: { flag } })
    expect(apart.map((g) => g.part)).toEqual(['', 'flag'])
    expect(boundsOf([apart[1]!]).min[1]).toBeCloseTo(0, 5)
    expect(boundsOf([apart[1]!]).max[1]).toBeCloseTo(4, 5)
  })

  it('puts a picture on the front of a panel and nowhere else', () => {
    const made = MadeSchema.parse({ of: OF, shapes: [{ is: 'panel', key: 'w', at: [0, 0, 0], size: [8, 4], face: 'test:star', margin: 1 }] })
    expect([...facesOf(made)]).toEqual(['test:star'])
    expect([...keysOf(made)]).toEqual(['w'])
    const [g] = buildMade(made, { chars: CHARS, face: () => [100, 200, 60, 20] })
    const { face, position } = g!.data
    for (let i = 0; i < face.length; i += 3) {
      if (!face[i + 2]) continue
      expect(position[i + 2]).toBeCloseTo(0.5, 5)
      // the left edge of the picture is a voxel in from the panel's own, its top as well
      expect(face[i]!).toBeCloseTo(100 + ((position[i]! + 3) / 6) * 60, 3)
      expect(face[i + 1]!).toBeCloseTo(200 + ((3 - position[i + 1]!) / 2) * 20, 3)
    }
    expect(face.filter((v, i) => i % 3 === 2 && v > 0).length).toBeGreaterThan(3)
  })

  it('puts a picture on the outside of a paper, all over it', () => {
    const paper = { is: 'sheet', strips: 'c', corners: [[-2, 6, 0], [2, 6, 0], [2, 0, 0], [-2, 0, 0]], curl: [0, 0, 1, 0], face: 'test:note' } // prettier-ignore
    const [{ data }] = build([paper], { face: () => [100, 50, 40, 60] }) as [MadeGroup]
    const shown = data.position.flatMap((_, i) => (i % 3 === 0 && data.face[i + 2] ? [i / 3] : []))
    expect(shown.length).toBeGreaterThan(0)
    for (const i of shown) {
      expect(data.normal[i * 3 + 2]).toBeGreaterThan(0)
      // (where the corner has curled it leans a little aside)
      expect(Math.abs(data.face[i * 3]! - 120 - data.position[i * 3]! * 10)).toBeLessThan(1.5)
      expect(data.face[i * 3 + 1]).toBeGreaterThanOrEqual(50)
      expect(data.face[i * 3 + 1]).toBeLessThanOrEqual(110)
    }
  })

  it('goes without what comes with a picture it has not, and the rest is as it was', () => {
    const board = { is: 'board', key: 'w', from: [-4, 1, 0], to: [4, 1, 0], size: [2, 1] }
    const note = { is: 'group', needs: 'test:note', shapes: [{ is: 'panel', key: 'c', at: [0, 2, 0], size: [2, 2], face: 'test:note' }, { is: 'board', key: 'w', from: [0, 4, 0], to: [0, 5, 0], size: [1, 1] }] } // prettier-ignore
    const last = { ...board, from: [-4, 8, 0], to: [4, 8, 0] }
    const corners = (g: MadeGroup[]) => g.reduce((n, { data }) => n + data.position.length / 3, 0)
    const [all, bare] = [build([board, note, last]), build([board, note, last], { without: (id) => id === 'test:note' })]
    expect(corners(bare)).toBe(corners(build([board, last])))
    // (the last board keeps its own grain and size)
    expect(bare[0]!.data.position.slice(-30)).toEqual(all[0]!.data.position.slice(-30))
  })

  it('takes a second colour along it: all of it by its end, none before it begins, and on one side when asked', () => {
    const profile = [[1, 0], [2, 2], [2, 8], [1, 10]] // prettier-ignore
    const plain = one({ is: 'turned', at: [0, 0, 0], profile, sides: 16 })
    expect(plain.blend).toBeUndefined()
    const at = (d: GeometryData, pick: (x: number, y: number, z: number) => boolean) =>
      [...d.blend!.share].filter((_, i) => pick(d.position[i * 3]!, d.position[i * 3 + 1]!, d.position[i * 3 + 2]!))
    const up = one({ is: 'turned', at: [0, 0, 0], profile, sides: 16, over: { key: 'c', from: 0.5, to: 1 } })
    // the same shape, a colour more
    expect(up.position).toEqual(plain.position)
    expect(up.blend!.with[at(up, () => true).indexOf(1)]).toBe(CHARS.indexOf('c') + 1)
    expect(Math.max(...at(up, (_x, y) => y < 3))).toBe(0)
    expect(Math.min(...at(up, (x, y, z) => y > 9.9 && Math.hypot(x, z) < 0.9))).toBeGreaterThan(0.9)
    const cheek = one({ is: 'turned', at: [0, 0, 0], profile, sides: 16, over: { key: 'c', from: -1, to: 0, side: 90 } })
    const sum = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length
    expect(sum(at(cheek, (x) => x > 1))).toBeGreaterThan(sum(at(cheek, (x) => x < -1)) + 0.3)
    for (const shape of [
      { is: 'tube', path: [[0, 0, 0], [0, 5, 0], [0, 10, 0]], r: 1 }, // prettier-ignore
      { is: 'leaf', at: [0, 0, 0], length: 6, width: 3 },
    ]) {
      const d = one({ ...shape, over: { key: 'c', from: 0, to: 1 } })
      expect(Math.min(...d.blend!.share)).toBeLessThan(0.1)
      expect(Math.max(...d.blend!.share)).toBeGreaterThan(0.9)
    }
    expect([...keysOf(MadeSchema.parse({ of: OF, shapes: [{ is: 'tube', key: 'w', path: [[0, 0, 0], [0, 5, 0]], r: 1, over: { key: 'c' } }] }))].sort()).toEqual(['c', 'w']) // prettier-ignore
  })

  it('has one crease down its front when that is all its ribs', () => {
    const d = one({ is: 'turned', at: [0, 0, 0], profile: [[2, 0], [2, 4]], sides: 24, edge: 0, ribs: { count: 1, depth: 0.2 } }) // prettier-ignore
    const ring = Array.from({ length: d.position.length / 3 }, (_, i) => d.position.slice(i * 3, i * 3 + 3)).filter(([x, , z]) => Math.hypot(x!, z!) > 1)
    const reach = (pick: (z: number) => boolean) => ring.filter(([x, , z]) => Math.abs(x!) < 0.3 && pick(z!)).map(([x, , z]) => Math.hypot(x!, z!))
    expect(Math.min(...reach((z) => z > 0))).toBeLessThan(Math.min(...reach((z) => z < 0)) - 0.2)
  })

  it('is lighter from far away', () => {
    const shapes = Object.values(SHAPES).map(({ shape }) => ({ key: 'w', ...shape }))
    const count = (fine: number) => build(shapes, { fine }).reduce((n, g) => n + triangles(g.data), 0)
    expect(count(0.45)).toBeLessThan(count(1) * 0.5)
  })
})

it('fills an outline with a bay in it, whole and once', () => {
  const bay = [[0, 0], [6, 0], [6, 6], [4, 6], [4, 2], [2, 2], [2, 6], [0, 6]] as const // prettier-ignore
  const area = filled(bay).reduce((sum, [a, b, c]) => {
    const [p, q, r] = [bay[a]!, bay[b]!, bay[c]!]
    return sum + ((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])) / 2
  }, 0)
  expect(area).toBeCloseTo(28, 6)
})
