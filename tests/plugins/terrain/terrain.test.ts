import { describe, expect, it } from 'vitest'
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'
import { mainland } from '../../../src/engine/world/siteRules'
import { genContext } from '../../../src/engine/world/WorldGen'
import { fillEnclosedWater, keepLargestComponent, ponds, quantile, rivers, shape, waterKindAt, type TerrainData } from '../../../src/plugins/terrain/gen'
import { cfg, GROUND, island, SIZE, WORLD } from './terrainIsland'

/** Islands looked at one by one: the first sixteen and a few from far apart. */
const SEEDS = [...Array.from({ length: 16 }, (_, i) => i + 1), 42, 777, 2024, 12345, 99999]

function components(land: Uint8Array, sx: number, sz: number): number {
  let count = 0
  let rest = land.slice()
  while (rest.some((v) => v)) {
    const biggest = keepLargestComponent(rest, sx, sz)
    rest = rest.map((v, i) => (biggest[i] ? 0 : v))
    count++
  }
  return count
}

describe('terrain island', () => {
  it('is one island of about the same size for every seed, inside a 128×128 world', async () => {
    const fractions: number[] = []
    for (const seed of SEEDS) {
      const { world, data } = await island(seed)
      expect(world.sizeX).toBe(SIZE)
      expect(components(data.land, SIZE, SIZE)).toBe(1)
      fractions.push(data.landFraction)
      // never touches the world edge
      for (let x = 0; x < SIZE; x++) {
        expect(data.land[x]).toBe(0)
        expect(data.land[x + (SIZE - 1) * SIZE]).toBe(0)
      }
    }
    for (const f of fractions) expect(f).toBeGreaterThan(0.34)
    expect(Math.max(...fractions) - Math.min(...fractions)).toBeLessThan(0.06)
  })

  it('made before 0.50 (raised land one block high) is fully walkable: a step up is all it takes, with nothing built', async () => {
    const report: string[] = []
    for (const seed of SEEDS) {
      const { data } = await island(seed, 1)
      report.push(`${seed}: regions=${data.regions} stairs=${data.stairsBuilt} bridges=${data.bridgesBuilt}`)
      expect(data.regions, report.join('\n')).toBe(1)
    }
  })

  it('lays the deck of a bridge in planks, its top where one walks', async () => {
    let decks = 0
    for (const seed of SEEDS) {
      const { world, data } = await island(seed)
      data.bridge!.forEach((deck, i) => {
        if (!deck) return
        decks++
        expect(world.getId(i % SIZE, deck - 1, (i / SIZE) | 0), `seed ${seed}`).toBe('core:planks')
      })
    }
    // (some of these islands have a bridge)
    expect(decks).toBeGreaterThan(0)
  })

  it('has one part to walk about big enough to live on, by the sea all round', async () => {
    for (const seed of SEEDS) {
      const { world, data } = await island(seed)
      const stand = new Int16Array(SIZE * SIZE).fill(-1)
      let land = 0
      for (let i = 0; i < stand.length; i++) {
        if (!data.land[i]) continue
        land++
        let y = 31
        while (world.getId(i % SIZE, y, (i / SIZE) | 0) === 'air') y--
        if (world.getId(i % SIZE, y, (i / SIZE) | 0) !== 'core:water') stand[i] = y + 1
      }
      const main = mainland({ sizeX: SIZE, sizeZ: SIZE, stand }, 1)
      const cells = main.reduce((n, v) => n + v, 0)
      expect(cells / land, `seed ${seed}`).toBeGreaterThan(0.45)
      // all of it is on the ground level: nothing raised can be walked onto
      main.forEach((v, i) => v && expect(stand[i]).toBe(GROUND))
    }
  })

  it('has two land levels at most: the ground (level with the sea) and two blocks higher', async () => {
    for (const seed of SEEDS) {
      const { world, data } = await island(seed)
      let low = 0
      let high = 0
      for (let z = 0; z < SIZE; z++) {
        for (let x = 0; x < SIZE; x++) {
          const i = x + z * SIZE
          let top = 0
          for (let y = 31; y >= 0; y--)
            if (world.getId(x, y, z) !== 'air') {
              top = y + 1
              break
            }
          if (!data.land[i]) {
            // the sea: water up to the ground level, nothing above
            expect(top, `sea ${x},${z}`).toBe(GROUND)
            expect(world.getId(x, GROUND - 1, z)).toBe('core:water')
            continue
          }
          expect(top, `land ${x},${z}`).toBeGreaterThanOrEqual(GROUND)
          expect(top, `land ${x},${z}`).toBeLessThanOrEqual(GROUND + 2)
          if (data.river[i] || data.bridge![i]) continue
          if (top === GROUND) low++
          else high++
        }
      }
      // most of the island is on the ground level, where the buildings go
      expect(low / (low + high), `seed ${seed}`).toBeGreaterThan(0.5)
      expect(high, `seed ${seed}`).toBeGreaterThan(0)
    }
  })
})

describe('what the island is shaped with', () => {
  it('a quantile is taken of the numbers that have an end', () => {
    expect(quantile(new Float32Array([3, 1, 2, Infinity]), 0.5)).toBe(3)
  })
  it('of several pieces of land only the largest is kept', () => {
    // two blobs: keep the 2-cell one
    const land = new Uint8Array([1, 1, 0, 0, 0, 0, 0, 1, 0])
    expect([...keepLargestComponent(land, 3, 3)]).toEqual([1, 1, 0, 0, 0, 0, 0, 0, 0])
  })
  it('water shut in by land is filled, the sea is not', () => {
    // ring of land with a hole in the middle → hole filled
    const ring = new Uint8Array(25)
    for (const i of [6, 7, 8, 11, 13, 16, 17, 18]) ring[i] = 1
    fillEnclosedWater(ring, 5, 5)
    expect(ring[12]).toBe(1)
    expect(ring[0]).toBe(0)
  })
})

describe('water after a load', () => {
  it('is the same river, pond and sea worked out again from the seed, without generating the island', async () => {
    for (const seed of [7, 4242]) {
      const { world, data } = await island(seed)
      const ctx = genContext(new VoxelWorld(), { seed, ...WORLD, tier: 2 })
      shape(ctx, cfg)
      rivers(ctx, cfg)
      ponds(ctx, cfg)
      const again = ctx.data.terrain as TerrainData
      const kinds = (t: TerrainData) => Array.from({ length: world.sizeX * world.sizeZ }, (_, i) => waterKindAt(t, i))
      expect(kinds(again)).toEqual(kinds(data))
      expect(new Set(kinds(again)).size).toBe(3)
    }
  })
})

describe('terrain variety', () => {
  it('produces multiple island archetypes and elevation layouts across seeds', async () => {
    const archetypes = new Set<string>()
    const layouts = new Set<string>()
    let waterfallSeeds = 0
    let realDropCells = 0
    for (let seed = 1; seed <= 20; seed++) {
      const { world, data } = await island(seed)
      if (data.archetype) archetypes.add(data.archetype)
      if (data.elevation) layouts.add(data.elevation)
      if ((data.waterfalls ?? 0) >= 1) waterfallSeeds++
      // Verify actual adjacent highland→lowland water drop cells exist when waterfalls are reported
      if (data.waterfalls) {
        let foundDrop = false
        for (let z = 1; z < SIZE - 1 && !foundDrop; z++) {
          for (let x = 1; x < SIZE - 1 && !foundDrop; x++) {
            const i = x + z * SIZE
            if (!data.river[i]) continue
            let top = 0
            for (let y = 31; y >= 0; y--)
              if (world.getId(x, y, z) === 'core:water') {
                top = y + 1
                break
              }
            if (top <= GROUND) continue
            for (const [dx, dz] of [
              [1, 0],
              [-1, 0],
              [0, 1],
              [0, -1],
            ] as const) {
              const j = x + dx + (z + dz) * SIZE
              if (!data.river[j]) continue
              let ntop = 0
              for (let y = 31; y >= 0; y--)
                if (world.getId(x + dx, y, z + dz) === 'core:water') {
                  ntop = y + 1
                  break
                }
              if (ntop > 0 && ntop < top) {
                foundDrop = true
                realDropCells++
              }
            }
          }
        }
        expect(foundDrop, `seed ${seed} reported ${data.waterfalls} waterfalls`).toBe(true)
      }
    }
    expect(archetypes.size).toBeGreaterThanOrEqual(4)
    expect(layouts.size).toBeGreaterThanOrEqual(4)
    expect(waterfallSeeds).toBeGreaterThanOrEqual(12)
    expect(realDropCells).toBeGreaterThanOrEqual(12)
  })

  it('produces varied coastline/surface materials while keeping abundant grass for village placement', async () => {
    for (const seed of [1, 7, 13, 42, 777]) {
      const { world, data } = await island(seed)
      const counts = new Map<string, number>()
      let land = 0
      for (let i = 0; i < data.land.length; i++) {
        if (!data.land[i] || data.river[i] || data.bridge![i]) continue
        land++
        const x = i % SIZE
        const z = (i / SIZE) | 0
        let top = ''
        for (let y = 31; y >= 0; y--) {
          const id = world.getId(x, y, z)
          if (id !== 'air') {
            top = id
            break
          }
        }
        counts.set(top, (counts.get(top) ?? 0) + 1)
      }
      expect((counts.get('core:grass') ?? 0) / land, `seed ${seed} grass share`).toBeGreaterThan(0.5)
      expect(counts.get('core:sand') ?? 0, `seed ${seed} sand`).toBeGreaterThan(100)
      expect(counts.size, `seed ${seed} surface materials`).toBeGreaterThanOrEqual(3)
    }
  })

  it('keeps strict inland water depth (no floating water) and lush pond sizes across 20 seeds', async () => {
    const highlandCoastalCliffs: number[] = []
    const bluffCoastalCliffs: number[] = []
    for (let seed = 1; seed <= 20; seed++) {
      const { world, data } = await island(seed)
      let pondCells = 0
      let coastalCliffs = 0
      for (let z = 0; z < SIZE; z++) {
        for (let x = 0; x < SIZE; x++) {
          const i = x + z * SIZE
          if (!data.land[i]) continue
          if (data.oceanDistance[i] === 1 && !data.river[i] && data.tier[i] === 1) coastalCliffs++
          if (data.river[i] === 2) pondCells++
          if (data.river[i]! > 0 && !data.bridge![i]) {
            let waterCount = 0
            for (let y = 0; y < 32; y++) {
              if (world.getId(x, y, z) === 'core:water') waterCount++
            }
            expect(waterCount, `seed ${seed} water depth at ${x},${z}`).toBe(1)
          }
        }
      }
      expect(pondCells, `seed ${seed} pond cells`).toBeGreaterThanOrEqual(14)
      if (data.elevation === 'highland') highlandCoastalCliffs.push(coastalCliffs)
      if (data.elevation === 'coastal_bluffs') bluffCoastalCliffs.push(coastalCliffs)
    }
    // (both layouts come up among these seeds)
    expect(highlandCoastalCliffs.length).toBeGreaterThan(0)
    expect(bluffCoastalCliffs.length).toBeGreaterThan(0)
    const avg = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length
    expect(avg(bluffCoastalCliffs)).toBeGreaterThan(avg(highlandCoastalCliffs) * 1.5)
  })
})
