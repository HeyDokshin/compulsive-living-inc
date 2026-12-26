import { describe, expect, it, vi } from 'vitest'
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'
import { genContext } from '../../../src/engine/world/WorldGen'
import { fillEnclosedWater, LANDMARKS, SILHOUETTES, STEPS, type TerrainData, WATER_RIVER, ZONES } from '../../../src/plugins/terrain/gen'
import { pieces } from '../../../src/plugins/terrain/genGrid'
import { faultsOf } from './islandRules'
import { cfg, GROUND, island, SIZE } from './terrainIsland'

// (many islands are made here, each once)
vi.setConfig({ testTimeout: 60_000 })

/** Islands looked at one by one: the first sixteen and a few from far apart (hundreds of others: tests/integration/islands-*.test.ts). */
const SEEDS = [...Array.from({ length: 16 }, (_, i) => i + 1), 42, 777, 2024, 12345, 99999]

describe('terrain island', () => {
  it('is as an island should be, whatever its seed', async () => {
    const wrong: string[] = []
    for (const seed of SEEDS) for (const fault of faultsOf(await island(seed))) wrong.push(`seed ${seed}: ${fault}`)
    expect(wrong).toEqual([])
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
          if (data.plan.stacks[i]) continue // (rocks in the sea stand higher)
          if (!data.land[i]) {
            // the sea: water up to the ground level, nothing above
            expect(top, `sea ${x},${z}`).toBe(GROUND)
            expect(world.getId(x, GROUND - 1, z)).toBe(data.bridge![i] ? 'core:planks' : 'core:water')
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
  it('water shut in by land is filled, the sea is not', () => {
    // ring of land with a hole in the middle → hole filled
    const ring = new Uint8Array(25)
    for (const i of [6, 7, 8, 11, 13, 16, 17, 18]) ring[i] = 1
    fillEnclosedWater(ring, 5, 5)
    expect(ring[12]).toBe(1)
    expect(ring[0]).toBe(0)
  })
})

describe('the plan of an island', () => {
  it('islands of different seeds are of every outline and have every landmark, the big one first', async () => {
    const outlines = new Set<string>()
    const big = new Set<string>()
    for (let seed = 1; seed <= 40; seed++) {
      const { plan } = (await island(seed)).data
      outlines.add(plan.silhouette)
      big.add(plan.landmarks[0]!.kind)
      expect(plan.landmarks.length, `seed ${seed}`).toBeGreaterThanOrEqual(2)
      expect(new Set(plan.landmarks.map((l) => l.kind)).size, `seed ${seed}`).toBe(plan.landmarks.length)
    }
    expect([...outlines].sort()).toEqual([...SILHOUETTES].sort())
    expect([...big].sort()).toEqual([...LANDMARKS].sort())
  })

  it('a lake as the big landmark is 120…260 cells of water with an islet in it', async () => {
    let lakes = 0
    for (let seed = 1; seed <= 60; seed++) {
      const { data: t } = await island(seed)
      const [first] = t.plan.landmarks
      if (first!.kind !== 'lake') continue
      lakes++
      const { label, sizes } = pieces(
        t.plan.water.map((v) => (v === 2 ? 1 : 0)),
        SIZE,
        SIZE,
      )
      const biggest = Math.max(...sizes)
      expect(biggest, `seed ${seed}`).toBeGreaterThanOrEqual(120)
      expect(biggest, `seed ${seed}`).toBeLessThanOrEqual(260)
      const lake = sizes.indexOf(biggest)
      const mid = first!.x + first!.z * SIZE
      let dry = 0
      for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) if (label[mid + dx + dz * SIZE] !== lake) dry++
      expect(dry, `seed ${seed}: the islet`).toBeGreaterThan(4)
    }
    expect(lakes).toBeGreaterThan(3)
  })

  it('the islet of a lake, big or small, is walked to over a bridge', async () => {
    let islets = 0
    for (let seed = 1; seed <= 60; seed++) {
      const { data: t } = await island(seed)
      const lake = t.plan.landmarks.find((l) => l.kind === 'lake')
      if (!lake) continue
      const { label } = pieces(
        t.land.map((v, i) => (v && t.tier[i] === 0 && (!t.river[i] || t.bridge![i]) ? 1 : 0)),
        SIZE,
        SIZE,
      )
      const home = label[t.plan.green.x + t.plan.green.z * SIZE]
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          const of = label[lake.x + dx + (lake.z + dz) * SIZE]!
          if (of < 0) continue
          islets++
          expect(of, `seed ${seed}`).toBe(home)
        }
    }
    expect(islets).toBeGreaterThan(20)
  })

  it('dunes are sand by the sea and have green hollows well behind it', async () => {
    const near = { sand: 0, all: 0 }
    const far = { sand: 0, all: 0 }
    for (let seed = 1; seed <= 60; seed++) {
      const { world, data: t } = await island(seed)
      t.plan.zones.forEach((zone, i) => {
        if (ZONES[zone] !== 'dunes' || t.tier[i] !== 0 || t.river[i]) return
        const of = t.oceanDistance[i]! <= 5 ? near : t.oceanDistance[i]! >= 11 ? far : null
        if (!of) return
        of.all++
        if (world.getId(i % SIZE, GROUND - 1, Math.floor(i / SIZE)) === 'core:sand') of.sand++
      })
    }
    expect(near.sand / near.all).toBeGreaterThan(0.75)
    expect(far.sand / far.all).toBeLessThan(0.5)
  })

  it('zones are places of some hundred cells, no two of a kind side by side', async () => {
    for (const seed of SEEDS) {
      const { plan } = (await island(seed)).data
      for (let z = 1; z < ZONES.length; z++) {
        const { sizes } = pieces(
          plan.zones.map((v) => (v === z ? 1 : 0)),
          SIZE,
          SIZE,
        )
        // (a stream or a ravine may cut a corner off one)
        const cells = sizes.reduce((a, b) => a + b, 0)
        if (cells) expect(Math.max(...sizes), `seed ${seed}: ${ZONES[z]}`).toBeGreaterThan(110)
        expect(Math.max(0, ...sizes), `seed ${seed}: ${ZONES[z]}`).toBeLessThan(1500)
      }
    }
  })

  it('rivers are wider where they meet the sea than where they rise', async () => {
    let [up, down, ups, downs] = [0, 0, 0, 0]
    for (const seed of SEEDS) {
      const { data: t } = await island(seed)
      const { label, sizes } = pieces(
        t.river.map((v, i) => (v === WATER_RIVER && t.tier[i] === 0 ? 1 : 0)),
        SIZE,
        SIZE,
      )
      // how thick the water is about a cell: cells of the river three steps round it
      for (let i = SIZE * 4; i < SIZE * (SIZE - 4); i++) {
        const l = label[i]!
        if (l < 0 || sizes[l]! < 60) continue
        let thick = 0
        for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) if (label[i + dx + dz * SIZE] === l) thick++
        const sea = t.oceanDistance[i]!
        if (sea > 2 && sea < 7) ((down += thick), downs++)
        else if (sea > 14) ((up += thick), ups++)
      }
    }
    expect(down / downs).toBeGreaterThan((up / ups) * 1.15)
  })

  it('an island of 128×128, as before, is planned as well', () => {
    for (const seed of [1, 7, 42, 777]) {
      const ctx = genContext(new VoxelWorld(), { seed, chunksX: 8, chunksZ: 8, height: 32 })
      for (const s of STEPS) s.run(ctx, cfg)
      const t = ctx.data.terrain as TerrainData
      expect(t.regions, `seed ${seed}`).toBe(1)
      expect(t.plan.landmarks.length, `seed ${seed}`).toBeGreaterThanOrEqual(1)
      expect(t.landFraction).toBeGreaterThan(0.33)
      expect(Math.max(...t.plan.zones)).toBeGreaterThan(1)
    }
  })
})
