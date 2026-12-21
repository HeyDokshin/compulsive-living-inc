import { describe, expect, it } from 'vitest'
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'
import { mainland } from '../../../src/engine/world/siteRules'
import { genContext, generateWorld, type WorldGenStep } from '../../../src/engine/world/WorldGen'
import {
  Config,
  connect,
  fillEnclosedWater,
  keepLargestComponent,
  ponds,
  quantile,
  rivers,
  shape,
  surface,
  voxels,
  waterKindAt,
  type TerrainData,
} from '../../../src/plugins/terrain/gen'

const cfg = Config.parse({})
const steps: WorldGenStep[] = [
  { id: 't:shape', order: 100, run: (c) => shape(c, cfg) },
  { id: 't:rivers', order: 200, run: (c) => rivers(c, cfg) },
  { id: 't:ponds', order: 210, run: (c) => ponds(c, cfg) },
  { id: 't:paths', order: 250, run: (c) => connect(c, cfg) },
  { id: 't:surface', order: 300, run: (c) => surface(c, cfg) },
  { id: 't:voxels', order: 400, run: (c) => voxels(c, cfg) },
]

async function island(seed: number, tier = 2) {
  let data: TerrainData | undefined
  const world = new VoxelWorld()
  await generateWorld(world, [...steps, { id: 't:grab', order: 999, run: (c) => void (data = c.data.terrain as TerrainData) }], {
    seed,
    chunksX: 8,
    chunksZ: 8,
    height: 32,
    tier,
  })
  return { world, data: data! }
}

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
    for (const seed of [1, 2, 3, 42, 777, 12345, 99999, 2024]) {
      const { world, data } = await island(seed)
      expect(world.sizeX).toBe(128)
      expect(components(data.land, 128, 128)).toBe(1)
      fractions.push(data.landFraction)
      // never touches the world edge
      for (let x = 0; x < 128; x++) {
        expect(data.land[x]).toBe(0)
        expect(data.land[x + 127 * 128]).toBe(0)
      }
    }
    for (const f of fractions) expect(f).toBeGreaterThan(0.34)
    expect(Math.max(...fractions) - Math.min(...fractions)).toBeLessThan(0.06)
  })

  it('made before 0.50 (raised land one block high) is fully walkable: stairs and bridges join every region', async () => {
    const report: string[] = []
    for (const seed of [1, 2, 3, 42, 777, 12345, 99999, 2024]) {
      const { world, data } = await island(seed, 1)
      report.push(`${seed}: regions=${data.regions} stairs=${data.stairsBuilt} bridges=${data.bridgesBuilt}`)
      expect(data.regions, report.join('\n')).toBe(1)
      // a bridge deck is a plank block whose top is the walkable height
      data.bridge!.forEach((deck, i) => {
        if (deck) expect(world.getId(i % 128, deck - 1, (i / 128) | 0)).toBe('core:planks')
      })
    }
  })

  it('has one part to walk about big enough to live on, by the sea all round', async () => {
    for (const seed of [1, 2, 3, 42, 777, 12345, 99999, 2024]) {
      const { world, data } = await island(seed)
      const stand = new Int16Array(128 * 128).fill(-1)
      let land = 0
      for (let i = 0; i < stand.length; i++) {
        if (!data.land[i]) continue
        land++
        let y = 31
        while (world.getId(i % 128, y, (i / 128) | 0) === 'air') y--
        if (world.getId(i % 128, y, (i / 128) | 0) !== 'core:water') stand[i] = y + 1
      }
      const main = mainland({ sizeX: 128, sizeZ: 128, stand }, 1)
      const cells = main.reduce((n, v) => n + v, 0)
      expect(cells / land, `seed ${seed}`).toBeGreaterThan(0.45)
      // all of it is on the ground level: nothing raised can be walked onto
      main.forEach((v, i) => v && expect(stand[i]).toBe(8))
    }
  })

  it('has two land levels at most: the ground (level with the sea) and two blocks higher', async () => {
    const ground = 8
    for (const seed of [1, 2, 3, 42, 777, 12345, 99999, 2024]) {
      const { world, data } = await island(seed)
      let low = 0
      let high = 0
      for (let z = 0; z < 128; z++) {
        for (let x = 0; x < 128; x++) {
          const i = x + z * 128
          let top = 0
          for (let y = 31; y >= 0; y--)
            if (world.getId(x, y, z) !== 'air') {
              top = y + 1
              break
            }
          if (!data.land[i]) {
            // the sea: water up to the ground level, nothing above
            expect(top, `sea ${x},${z}`).toBe(ground)
            expect(world.getId(x, ground - 1, z)).toBe('core:water')
            continue
          }
          expect(top, `land ${x},${z}`).toBeGreaterThanOrEqual(ground)
          expect(top, `land ${x},${z}`).toBeLessThanOrEqual(ground + 2)
          if (data.river[i] || data.bridge![i]) continue
          if (top === ground) low++
          else high++
        }
      }
      // most of the island is on the ground level, where the buildings go
      expect(low / (low + high), `seed ${seed}`).toBeGreaterThan(0.5)
      expect(high, `seed ${seed}`).toBeGreaterThan(0)
    }
  })

  it('helpers: quantile, largest component, enclosed water', () => {
    expect(quantile(new Float32Array([3, 1, 2, Infinity]), 0.5)).toBe(3)
    // two blobs: keep the 2-cell one
    const land = new Uint8Array([1, 1, 0, 0, 0, 0, 0, 1, 0])
    expect([...keepLargestComponent(land, 3, 3)]).toEqual([1, 1, 0, 0, 0, 0, 0, 0, 0])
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
      const ctx = genContext(new VoxelWorld(), { seed, chunksX: 8, chunksZ: 8, height: 32, tier: 2 })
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
        for (let z = 1; z < 127 && !foundDrop; z++) {
          for (let x = 1; x < 127 && !foundDrop; x++) {
            const i = x + z * 128
            if (!data.river[i]) continue
            let top = 0
            for (let y = 31; y >= 0; y--)
              if (world.getId(x, y, z) === 'core:water') {
                top = y + 1
                break
              }
            if (top <= 8) continue
            for (const [dx, dz] of [
              [1, 0],
              [-1, 0],
              [0, 1],
              [0, -1],
            ] as const) {
              const j = x + dx + (z + dz) * 128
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
        const x = i % 128
        const z = (i / 128) | 0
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

  it('keeps walkability and low-land share invariants across 16 seeds', async () => {
    for (let seed = 1; seed <= 16; seed++) {
      const { world, data } = await island(seed)
      const stand = new Int16Array(128 * 128).fill(-1)
      let land = 0
      let low = 0
      let high = 0
      for (let i = 0; i < stand.length; i++) {
        if (!data.land[i]) continue
        land++
        let y = 31
        while (world.getId(i % 128, y, (i / 128) | 0) === 'air') y--
        if (world.getId(i % 128, y, (i / 128) | 0) !== 'core:water') {
          stand[i] = y + 1
          if (!data.river[i] && !data.bridge![i]) {
            if (y + 1 === 8) low++
            else high++
          }
        }
      }
      expect(low / (low + high), `seed ${seed} low share`).toBeGreaterThan(0.5)
      expect(high, `seed ${seed} high land`).toBeGreaterThan(0)
      const main = mainland({ sizeX: 128, sizeZ: 128, stand }, 1)
      const cells = main.reduce((n, v) => n + v, 0)
      expect(cells / land, `seed ${seed} mainland`).toBeGreaterThan(0.45)
    }
  })

  it('keeps strict inland water depth (no floating water) and lush pond sizes across 20 seeds', async () => {
    const highlandCoastalCliffs: number[] = []
    const bluffCoastalCliffs: number[] = []
    for (let seed = 1; seed <= 20; seed++) {
      const { world, data } = await island(seed)
      let pondCells = 0
      let coastalCliffs = 0
      for (let z = 0; z < 128; z++) {
        for (let x = 0; x < 128; x++) {
          const i = x + z * 128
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
    if (highlandCoastalCliffs.length && bluffCoastalCliffs.length) {
      const avg = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length
      expect(avg(bluffCoastalCliffs)).toBeGreaterThan(avg(highlandCoastalCliffs) * 1.5)
    }
  })
})
