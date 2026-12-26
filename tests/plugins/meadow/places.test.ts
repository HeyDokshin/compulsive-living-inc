/** The meadow of a new island by its places: what grows where; and that land without places has the meadow it always had. */
import { describe, expect, it } from 'vitest'
import { Config } from '../../../src/plugins/meadow/config'
import { Top, Water, type MeadowGround } from '../../../src/plugins/meadow/land'
import { piecesOf } from '../../../src/plugins/meadow/places'
import { placeRules, spotsOf } from '../../../src/plugins/meadow/placesConfig'
import { Kind, KINDS } from '../../../src/plugins/meadow/kinds'
import { growMeadow, kindOf, STRIDE, type Meadow, type MeadowRules } from '../../../src/plugins/meadow/scatter'
import { fernShape, irisShape, marramShape, mossShape, mushroomShape } from '../../../src/plugins/meadow/wildShapes'

const cfg = Config.parse({})
const N = 60
/** Six strips of ten cells: a wood, a meadow, a wetland with a stream down its middle, heights with rock, dunes, and no place at all. */
const STRIPS = ['wood', 'meadow', 'wetland', 'heights', 'dunes', null] as const
const stripAt = (x: number) => STRIPS[Math.floor(x / 10)] ?? null

function ground(): MeadowGround {
  const g: MeadowGround = {
    sizeX: N,
    sizeZ: N,
    land: new Int16Array(N * N).fill(8),
    top: new Uint8Array(N * N).fill(Top.Lawn),
    surface: new Float32Array(N * N),
    water: new Uint8Array(N * N),
    blocked: new Uint8Array(N * N),
  }
  for (let z = 0; z < N; z++) {
    for (let x = 40; x < 50; x++) g.top[x + z * N] = Top.Sand
    for (let x = 34; x < 37; x++) g.top[x + z * N] = Top.Bare
    const i = 25 + z * N
    g.top[i] = Top.Water
    g.water[i] = Water.River
    g.land[i] = 7
    g.surface[i] = 7.9
  }
  return g
}
const usual: MeadowRules = {
  tufts: cfg.tufts,
  patchScale: cfg.patchScale,
  patchiness: cfg.patchiness,
  clover: cfg.clover,
  pebbles: cfg.pebbles,
  shells: cfg.shells,
  reeds: cfg.reeds,
  density: 1,
  bloomShare: cfg.blooms.share,
  bloomPer: cfg.blooms.per,
  bushField: cfg.bushes.field,
  mushrooms: 1,
  bloomModels: cfg.blooms.models.length,
  shrubModels: cfg.bushes.models.length,
}
const pieces = piecesOf(N, N, (x) => stripAt(x))!
const rules = (more: Partial<MeadowRules> = {}): MeadowRules => ({ ...usual, byPlace: placeRules(cfg, pieces.kinds, 5), ...more })
const placed = (more: Partial<MeadowRules> = {}) => growMeadow({ ...ground(), place: pieces.of }, 5, rules(more))
/** Plants of a kind by the strip they stand in. */
function strips(m: Meadow, k: Kind): number[] {
  const n = STRIPS.map(() => 0)
  for (let i = 0; i < m.counts[k]!; i++) n[Math.floor(m.items[k]![i * STRIDE]! / 10)]!++
  return n
}

describe('the meadow by places', () => {
  it('finds each place, and none on an island from before there were any', () => {
    expect(pieces.kinds).toEqual(['', 'wood', 'meadow', 'wetland', 'heights', 'dunes'])
    expect(piecesOf(N, N, () => null)).toBeNull()
  })

  it('without places it is the meadow it always was', () => {
    const was = growMeadow(ground(), 5, usual)
    for (const k of [Kind.Fern, Kind.Mushroom, Kind.Iris, Kind.Marram, Kind.Moss]) expect(was.counts[k]).toBe(0)
    // …and so it is where an island with places has none
    const now = placed()
    const last = (m: Meadow) => Array.from({ length: KINDS }, (_, k) => strips(m, k)[5])
    expect(last(now)).toEqual(last(was))
  })

  it('ferns and mushrooms grow in the wood, irises by the stream, moss on the heights, beach grass on the dunes', () => {
    const m = placed()
    const [woodFerns, meadowFerns] = strips(m, Kind.Fern)
    expect(woodFerns).toBeGreaterThan(20)
    expect(meadowFerns).toBe(0)
    expect(strips(m, Kind.Mushroom)[0]).toBeGreaterThan(3)
    expect(strips(m, Kind.Iris)).toEqual([0, 0, m.counts[Kind.Iris], 0, 0, 0])
    expect(m.counts[Kind.Iris]).toBeGreaterThan(10)
    for (let i = 0; i < m.counts[Kind.Iris]!; i++) expect([24, 26]).toContain(Math.floor(m.items[Kind.Iris]![i * STRIDE]!))
    expect(strips(m, Kind.Marram)).toEqual([0, 0, 0, 0, m.counts[Kind.Marram], 0])
    expect(m.counts[Kind.Marram]).toBeGreaterThan(60)
    expect(strips(m, Kind.Moss)[3]).toBeGreaterThan(40)
  })

  it('a place has flowers of its own list only, and most of them in the meadow', () => {
    const m = placed()
    const { models } = cfg.blooms
    const byPlace = placeRules(cfg, pieces.kinds, 5)
    for (let i = 0; i < m.counts[Kind.Bloom]!; i++) {
      const o = i * STRIDE
      const strip = Math.floor(m.items[Kind.Bloom]![o]! / 10)
      if (STRIPS[strip]) expect(byPlace[strip + 1]!.flowers).toContain(kindOf(m.items[Kind.Bloom]![o + 5]!, models.length, models.length, 0, 0))
    }
    const [wood, meadow, , heights] = strips(m, Kind.Bloom)
    expect(meadow).toBeGreaterThan(wood! * 2)
    expect(meadow).toBeGreaterThan(heights! * 1.5)
  })

  it('every flower and bush a place names is one of the models', () => {
    for (const [kind, p] of Object.entries(cfg.places)) {
      if (!('shrubs' in p)) continue
      for (const id of p.flowers.flat()) expect(cfg.blooms.models, kind).toContain(id)
      for (const id of p.shrubs) expect(cfg.bushes.models, kind).toContain(id)
    }
  })

  it('no mushrooms out of their time, no irises amid the snow; pulled up with the grass they come back with it', () => {
    expect(placed({ mushrooms: 0 }).counts[Kind.Mushroom]).toBe(0)
    expect(placed({ withered: 0.6 }).counts[Kind.Iris]).toBe(0)
    const g = { ...ground(), place: pieces.of, grown: new Uint8Array(N * N).fill(120) }
    const m = growMeadow(g, 5, rules())
    expect(m.counts[Kind.Fern]! + m.counts[Kind.Iris]! + m.counts[Kind.Mushroom]!).toBe(0)
    expect(m.counts[Kind.Marram]).toBeGreaterThan(0)
  })

  it('mushrooms stand in a ring round the old tree', () => {
    const spots = spotsOf(cfg, [{ kind: 'old_tree', x: 15, z: 30, r: 9 }])
    const m = placed({ spots })
    const { ring } = cfg.places.about.old_tree
    let round = 0
    for (let i = 0; i < m.counts[Kind.Mushroom]!; i++) {
      const o = i * STRIDE
      const d = Math.hypot(m.items[Kind.Mushroom]![o]! - 15.5, m.items[Kind.Mushroom]![o + 2]! - 30.5)
      if (Math.abs(d - ring) < 0.3) round++
    }
    expect(round).toBeGreaterThan(20)
  })
})

describe('shapes of what grows only in some places', () => {
  it.each([
    ['a fern', fernShape(0.5), 0.75],
    ['mushrooms', mushroomShape(0.2), 0.25],
    ['an iris', irisShape(0.7), 0.9],
    ['beach grass', marramShape(0.6), 0.8],
    ['moss', mossShape(), 0.12],
  ])('%s stands on the ground, as tall as it should be, of whole triangles', (_, s, tall) => {
    const n = s.position.length / 3
    expect(s.normal.length / 3).toBe(n)
    expect(s.bend.length).toBe(n)
    let top = 0
    let bottom = 1
    for (let i = 0; i < n; i++) {
      const y = s.position[i * 3 + 1]!
      top = Math.max(top, y)
      bottom = Math.min(bottom, y)
    }
    expect(top).toBeLessThan(tall)
    expect(top).toBeGreaterThan(tall * 0.35)
    // its foot is in the ground: nothing shows under it on a slope
    expect(bottom).toBeLessThanOrEqual(0)
    expect(bottom).toBeGreaterThan(-0.15)
    for (const i of s.index) expect(i).toBeLessThan(n)
    for (const v of [...s.position, ...s.normal, ...s.shade]) expect(Number.isFinite(v)).toBe(true)
  })
})
