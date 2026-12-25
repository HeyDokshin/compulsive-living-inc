import { describe, expect, it } from 'vitest'
import { inWater, oldPiers, pieces, renewOldPiers, type Columns, type DeckCell } from '../../../src/plugins/piers/layout'

const sizes = { postEvery: 2, postOut: 0.1, postDrop: 0.5, legDrop: 4 }
const run = (w: number, length: number, at: (k: number, lane: number) => { x: number; z: number }): DeckCell[] =>
  Array.from({ length: w * length }, (_, i) => ({ ...at(Math.floor(i / w), i % w), y: 8 }))

describe('a pier is put together', () => {
  it('two wide, out to the east: posts outside it every other row, legs under each', () => {
    const cells = run(2, 5, (k, lane) => ({ x: 10 + k, z: 20 + lane }))
    const out = pieces(cells, (x) => x === 9, sizes)
    expect(out.filter((p) => p.part === 'post').map((p) => p.x)).toEqual([11.5, 11.5, 13.5, 13.5])
    expect(out.filter((p) => p.part === 'mooring').map((p) => [p.x, p.z])).toEqual([
      [15, 19.9],
      [15, 22.1],
    ])
    expect(out.filter((p) => p.part === 'leg')).toHaveLength(6)
  })

  it('ties boats up at the sea end, whichever way it goes', () => {
    const west = pieces(
      run(2, 4, (k, lane) => ({ x: 10 - k, z: 20 + lane })),
      (x) => x === 11,
      sizes,
    )
    expect(west.filter((p) => p.part === 'mooring').map((p) => p.x)).toEqual([7, 7])
    const north = pieces(
      run(1, 2, (k) => ({ x: 5, z: 10 - k })),
      (_x, z) => z === 11,
      sizes,
    )
    expect(north.filter((p) => p.part === 'mooring').map((p) => p.z)).toEqual([9, 9])
  })

  it('a square one goes the way the land lies', () => {
    const square = run(2, 2, (k, lane) => ({ x: 10 + k, z: 20 + lane }))
    expect(pieces(square, (x) => x === 9, sizes)[0]!.rotY).toBe(Math.PI / 2)
    expect(pieces(square, (_x, z) => z === 19, sizes)[0]!.rotY).toBe(0)
  })

  it('two piers are two piers', () => {
    const two = [...run(2, 3, (k, lane) => ({ x: 10 + k, z: 20 + lane })), ...run(2, 3, (k, lane) => ({ x: 30 + lane, z: 5 - k }))]
    expect(pieces(two, () => false, sizes).filter((p) => p.part === 'mooring')).toHaveLength(4)
  })
})

describe('the water round a pier', () => {
  it('runs round a post as thick and as high as its model is, turned as it stands', () => {
    const o = inWater({ part: 'post', x: 10, y: 7.5, z: 20, rotY: Math.PI / 2 }, { size: [4, 20, 8], pivot: [2, 1, 4], scale: 1 / 16 })
    expect([o.low, o.high]).toEqual([7.5 - 1 / 16, 7.5 + 19 / 16])
    expect(o.radius).toBeCloseTo(Math.hypot(1 / 8, 1 / 4))
    expect(Math.max(...o.outline!.map((p) => p.x)) - 10).toBeCloseTo(1 / 4)
    expect(Math.max(...o.outline!.map((p) => p.z)) - 20).toBeCloseTo(1 / 8)
  })
})

describe('piers of older islands', () => {
  /** Sea 8 deep on a bed of sand; `over` gives the planks of a column. */
  const island = (over: (x: number, z: number) => number[]): Columns => ({
    sizeX: 20,
    sizeZ: 20,
    sea: 8,
    surfaceY: (x, z) => Math.max(3, ...over(x, z).map((y) => y + 1)),
    getBlock: (x, y, z) => (over(x, z).includes(y) ? 'core:planks' : y < 3 ? 'core:sand' : y < 8 ? 'core:water' : 'air'),
  })
  const pier = (x: number, z: number) => (z < 5 || z > 6 || x < 4 || x > 8 ? [] : x % 2 ? [3, 4, 5, 6, 7] : [7])

  it('are found whole by their posts', () => {
    expect(oldPiers(island(pier), 'core:planks')).toHaveLength(10)
  })

  it('are rebuilt when an older island loads: a deck on top, the sea where the posts stood, once', () => {
    // the island as blocks that can be changed: what was set, else what the columns say
    const base = island(pier)
    const set = new Map<string, string>()
    const getBlock = (x: number, y: number, z: number) => set.get(`${x},${y},${z}`) ?? base.getBlock(x, y, z)
    const w = {
      ...base,
      getBlock,
      surfaceY: (x: number, z: number) => {
        for (let y = 15; y >= 0; y--) if (!['air', 'core:water'].includes(getBlock(x, y, z))) return y + 1
        return 0
      },
      setBlock: (x: number, y: number, z: number, id: string) => void set.set(`${x},${y},${z}`, id),
    }
    expect(renewOldPiers(w, 'core:planks', 'core:water', 'piers:deck')).toBe(10)
    for (let x = 4; x <= 8; x++)
      for (const z of [5, 6]) {
        expect(getBlock(x, 7, z)).toBe('piers:deck')
        for (let y = 3; y < 7; y++) expect(getBlock(x, y, z)).toBe('core:water')
        expect(getBlock(x, 2, z)).toBe('core:sand') // the sea bed stays
        expect(w.surfaceY(x, z)).toBe(8)
      }
    // a second load finds no old piers left
    expect(renewOldPiers(w, 'core:planks', 'core:water', 'piers:deck')).toBe(0)
  })

  it('a bridge stays a bridge', () => {
    expect(
      oldPiers(
        island((x, z) => (pier(x, z).length ? [7] : [])),
        'core:planks',
      ),
    ).toEqual([])
    expect(
      oldPiers(
        island((x, z) => (pier(x, z).length ? [8, 9] : [])),
        'core:planks',
      ),
    ).toEqual([])
  })
})
