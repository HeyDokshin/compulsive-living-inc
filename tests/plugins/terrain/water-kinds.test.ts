import { describe, expect, it } from 'vitest'
import { WATER_POND, WATER_RIVER, waterKindAt } from '../../../src/plugins/terrain/gen'
import { waterDepths } from '../../../src/plugins/terrain/waterCells'
import { generatedKinds, KINDS, kindsFromBlocks, sameIsland } from '../../../src/plugins/terrain/waterMap'
import { cfg, island } from './terrainIsland'

describe('water kinds', () => {
  it('tells rivers, ponds and the sea apart', () => {
    const land = new Uint8Array([0, 1, 1, 1])
    const river = new Uint8Array([0, WATER_RIVER, WATER_POND, 0])
    expect(waterKindAt({ land, river }, 0)).toBe('sea')
    expect(waterKindAt({ land, river }, 1)).toBe('river')
    expect(waterKindAt({ land, river }, 2)).toBe('pond')
  })
})

/** The cells of a drawing: `.` land, a digit: so many blocks of water, `=` a bridge without water, `#` a pier over deep water. */
function drawn(rows: string[]) {
  const cells = rows.join('')
  const depth = Uint8Array.from(cells, (c) => (c === '#' ? 3 : Number(c) || 0))
  const deck = Uint8Array.from(cells, (c) => (c === '=' || c === '#' ? 1 : 0))
  return { depth, deck, stand: depth.map((d) => 8 - d) }
}

describe('the water of an island of an older generator, by its blocks', () => {
  it('deep water from the edge is the sea, shallow water that runs into it a river, shut in water a pond', () => {
    const rows = [
      '33333333', //
      '3#....33',
      '33.11.13', // a pond, and the mouth of a river
      '33.11.13',
      '33....=3', // a bridge over the river
      '33.1121.', // (two deep under a fall)
      '33......',
      '33333333',
    ]
    const kinds = kindsFromBlocks(drawn(rows), 8, 8)
    const told = Array.from({ length: 8 }, (_, z) => Array.from({ length: 8 }, (_, x) => (rows[z]![x] === '.' ? '.' : KINDS[kinds[x + z * 8]!]![0])).join(''))
    expect(told).toEqual([
      'ssssssss', //
      'ss....ss',
      'ss.pp.rs',
      'ss.pp.rs',
      'ss....rs',
      'ss.rrrr.',
      'ss......',
      'ssssssss',
    ])
  })
})

describe("is an island of today's generator", () => {
  /** The columns of an island as the plugin sees them; `dry`: ponds without their water, as edits beside them left them before 0.82. */
  async function columns(seed: number, dry = false) {
    const { world, data } = await island(seed)
    const block = (x: number, y: number, z: number) => {
      const id = world.getId(x, y, z)
      return dry && id === 'core:water' && data.river[x + z * world.sizeX] === WATER_POND ? 'air' : id
    }
    const surfaceY = (x: number, z: number) => {
      let y = world.height
      while (y > 0 && ['air', 'core:water'].includes(block(x, y - 1, z))) y--
      return y
    }
    const { sizeX, sizeZ, height } = world
    return { data, cells: waterDepths({ sizeX, sizeZ, height, AIR: 'air', getBlock: block, surfaceY }, (id) => id === 'core:water') }
  }

  it.each([1, 7, 42])('seed %i: its own rivers and ponds are found on it, dry ones too; those of another seed are not', async (seed) => {
    const own = await columns(seed)
    const beds = own.cells.stand
    expect(sameIsland(own.data, beds, own.cells, cfg.sameIsland)).toBe(true)
    expect(sameIsland(own.data, beds, (await columns(seed, true)).cells, cfg.sameIsland)).toBe(true)
    expect(sameIsland(own.data, beds, (await columns(seed + 1)).cells, cfg.sameIsland)).toBe(false)
    expect(Array.from(generatedKinds(own.data), (k) => KINDS[k])).toEqual(Array.from(own.data.land, (_, i) => waterKindAt(own.data, i)))
  })
})
