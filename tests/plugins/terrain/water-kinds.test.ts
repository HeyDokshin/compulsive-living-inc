import { describe, expect, it, vi } from 'vitest'
import type { WorldGenContext } from '../../../src/sdk'
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'
import { genContext } from '../../../src/engine/world/WorldGen'
import { WATER_POND, WATER_RIVER, type WaterKind, waterKindAt } from '../../../src/plugins/terrain/gen'
import { waterDepths } from '../../../src/plugins/terrain/waterCells'
import { generatedKinds, KINDS, kindsFromBlocks } from '../../../src/plugins/terrain/waterMap'
import * as later from './gen090/gen'
import * as old from './oldGen'
import { island } from './terrainIsland'

vi.setConfig({ testTimeout: 60_000 })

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
  it('deep water from the edge is the sea, shallow water that runs into it a river; shut in, wide water is a pond and a brook a river', () => {
    const rows = [
      '33333333333', //
      '3#.......33',
      '33.111...13', // a pond, and the mouth of a river
      '33.111...13',
      '33.111...=3', // a bridge over the river
      '33.....121.', // (two deep under a fall)
      '33.........',
      '33.1111.113', // a brook that got lost
      '33333333333',
    ]
    const w = rows[0]!.length
    const kinds = kindsFromBlocks(drawn(rows), w, rows.length)
    const told = rows.map((row, z) => Array.from(row, (c, x) => (c === '.' ? '.' : KINDS[kinds[x + z * w]!]![0])).join(''))
    expect(told).toEqual([
      'sssssssssss', //
      'ss.......ss',
      'ss.ppp...rs',
      'ss.ppp...rs',
      'ss.ppp...rs',
      'ss.....rrr.',
      'ss.........',
      'ss.rrrr.rrs',
      'sssssssssss',
    ])
  })
})

describe('the water of whole islands made before their saves kept its kinds', () => {
  type Step = (c: WorldGenContext) => void
  const GENERATORS: Record<string, { steps: Step[]; kindAt: (t: never, i: number) => WaterKind | null }> = {
    '0.50…0.73': {
      steps: [old.shape, old.rivers, old.ponds, old.connect, old.surface, old.voxels].map((run) => (c) => run(c, old.Config.parse({}))),
      kindAt: old.waterKindAt,
    },
    '0.74…0.93': { steps: later.STEPS.map((run) => (c) => run(c, later.Config.parse({}))), kindAt: later.waterKindAt },
  }
  const wet = (id: string) => id === 'core:water'

  // (rivers that never got to the sea are on 5, 37, 91 and 113 of the later ones)
  // (sixty islands of each, twenty at a time)
  const some = Object.keys(GENERATORS).flatMap((which) => [1, 41, 81].map((from) => [which, from, from + 38] as const))
  it.each(some)('%s: told right on every second island from %d to %d', (which, from, to) => {
    const { steps, kindAt } = GENERATORS[which]!
    const wrong: string[] = []
    for (let seed = from; seed <= to; seed += 2) {
      const world = new VoxelWorld()
      const ctx = genContext(world, { seed, chunksX: 8, chunksZ: 8, height: 32, tier: 2 })
      for (const run of steps) run(ctx)
      const { sizeX, sizeZ, height } = world
      const surfaceY = (x: number, z: number) => {
        let y = height
        while (y > 0 && ['air', 'core:water'].includes(world.getId(x, y - 1, z))) y--
        return y
      }
      const cells = waterDepths({ sizeX, sizeZ, height, AIR: 'air', getBlock: (x: number, y: number, z: number) => world.getId(x, y, z), surfaceY }, wet)
      const told = kindsFromBlocks(cells, sizeX, sizeZ)
      const bad = told.reduce((n, k, i) => n + (cells.depth[i] && KINDS[k] !== kindAt(ctx.data.terrain as never, i) ? 1 : 0), 0)
      if (bad) wrong.push(`seed ${seed}: ${bad} cells`)
    }
    expect(wrong).toEqual([])
  })
})

it('what the generator makes is what is kept', async () => {
  const { data } = await island(7)
  expect(Array.from(generatedKinds(data), (k) => KINDS[k])).toEqual(Array.from(data.land, (_, i) => waterKindAt(data, i)))
})
