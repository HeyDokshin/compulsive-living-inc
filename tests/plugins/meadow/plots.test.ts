/**
 * Where the ground changes the meadow is grown anew only round it, and comes out as if all of it were: over many
 * random edits of real ground (digging, filling, ponds dug, buildings, trails, what is taken and planted, rocks).
 */
import { describe, expect, it } from 'vitest'
import type { PluginApi } from '../../../src/sdk'
import { LIQUID_INSET } from '../../../src/engine/world/mesher/mesher'
import { Config } from '../../../src/plugins/meadow/config'
import { GroundReader } from '../../../src/plugins/meadow/ground'
import { lilyReach } from '../../../src/plugins/meadow/lilies'
import { Plots, type Growth } from '../../../src/plugins/meadow/plots'
import { KINDS, Took } from '../../../src/plugins/meadow/kinds'
import { growMeadow, lawnEdges, STRIDE, type Meadow, type MeadowRules } from '../../../src/plugins/meadow/scatter'
import { waterKindAt } from '../../../src/plugins/terrain/gen'
import { island, SIZE } from '../terrain/terrainIsland'

const cfg = Config.parse({})
const rules: MeadowRules = {
  ...cfg,
  density: 1,
  grass: 1.4,
  bushEdge: cfg.bushes.edge,
  bushNear: cfg.bushes.near,
  bushField: cfg.bushes.field,
  borderBush: cfg.bushes.border,
  borderBloom: cfg.blooms.border,
  bloomShare: cfg.blooms.share,
  bloomPer: cfg.blooms.per,
  bloomClump: cfg.blooms.clump,
  turf: 1,
  plumes: 0.2,
}
const LAWN = new Set(['core:grass'])

/** The least of the game the reader asks for, over an island that can be dug: a height, a block on top and water a column. */
async function land(seed: number) {
  const { world, data } = await island(seed)
  const at = (x: number, z: number) => x + z * SIZE
  const cols = Array.from({ length: SIZE * SIZE }, (_, i) => {
    const [x, z] = [i % SIZE, Math.floor(i / SIZE)]
    let y = world.surfaceY(x, z)
    const wet = world.getId(x, y - 1, z) === 'core:water'
    const top = y
    while (y > 0 && world.getId(x, y - 1, z) === 'core:water') y--
    return { y, id: world.getId(x, y - 1, z), water: wet ? top : 0, kind: wet ? waterKindAt(data, i) : null }
  })
  const blocked = new Set<number>()
  const worn = new Map<number, number>()
  const tags: Record<string, string[]> = { '#core:liquid': ['core:water'], [cfg.lawn]: [...LAWN], [cfg.beach]: ['core:sand'] }
  const services: Record<string, unknown> = {
    'terrain:water': { kindAt: (x: number, z: number) => cols[at(x, z)]!.kind },
    'trails:wear': { at: (x: number, z: number) => (worn.get(at(x, z)) ?? 0) / 255 },
    // rocks stand by the banks, where the land beside the water is dry (a stand-in for the boulders: they follow the ground too)
    'boulders:clearance': {
      blocked: (x: number, z: number) => {
        const [cx, cz] = [Math.floor(x), Math.floor(z)]
        return (
          (cx * 7 + cz * 3) % 5 === 0 && [1, -1, SIZE, -SIZE].some((d) => cols[at(cx, cz) + d] && !cols[at(cx, cz) + d]!.water && cols[at(cx, cz) + d]!.y >= 8)
        )
      },
    },
  }
  const find = (name: string) => services[name]
  const api = {
    world: {
      sizeX: SIZE,
      sizeZ: SIZE,
      height: 32,
      surfaceY: (x: number, z: number) => cols[at(x, z)]!.y,
      getBlock: (x: number, y: number, z: number) => {
        const c = cols[at(x, z)]!
        return y < c.y ? c.id : y < c.water ? 'core:water' : 'air'
      },
      blockerAt: (x: number, z: number) => (blocked.has(at(x, z)) ? {} : undefined),
    },
    render: { water: { surfaceAt: (x: number, z: number) => cols[at(x, z)]!.water - LIQUID_INSET } },
    registry: () => ({ resolve: (tag: string) => (tags[tag] ?? []).map((id) => ({ id })) }),
    services: { find, get: find },
  } as unknown as PluginApi
  return { api, cols, blocked, worn }
}

/** A steady row of chances. */
function dice(seed: number) {
  let s = seed
  return (n: number) => {
    s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff
    return Math.floor((s / 0x7fffffff) * n) % n
  }
}

const plain = (m: Meadow) => Array.from({ length: KINDS }, (_, k) => Array.from(m.items[k]!.subarray(0, m.counts[k]! * STRIDE)))

describe('the meadow in plots', () => {
  it.each([
    [7, 8],
    [3, 24],
  ])('is after 240 edits what it would be grown anew (seed %i, regions of %i blocks)', async (seed, region) => {
    const { api, cols, blocked, worn } = await land(seed)
    const kept = { took: new Map<number, number>(), planted: new Set<number>(), growing: new Map<number, number>(), cleared: new Map<string, Set<number>>() }
    const by: Growth = { seed, rules, reach: lilyReach(cfg.lily) }
    const reader = new GroundReader(api, cfg, kept)
    reader.all()
    reader.ground.edges = lawnEdges(reader.ground)
    const plots = new Plots(SIZE, SIZE, region)
    plots.all()
    let grown = 0
    const count = () => void grown++
    plots.grow(reader.ground, by, count)
    expect(grown).toBe(plots.cols * plots.rows)

    const roll = dice(seed)
    const land_ = cols.flatMap((c, i) => (c.water ? [] : [i]))
    const shore = cols.flatMap((c, i) => (c.water && [1, -1, SIZE, -SIZE].some((d) => cols[i + d] && !cols[i + d]!.water) ? [i] : []))
    grown = 0
    for (let n = 1; n <= 240; n++) {
      const i = roll(3) ? land_[roll(land_.length)]! : shore[roll(shore.length)]!
      const [x, z] = [i % SIZE, Math.floor(i / SIZE)]
      const c = cols[i]!
      const key = x * 65536 + z
      switch (roll(8)) {
        case 0: // dug
          c.y--
          c.id = 'core:soil'
          break
        case 1: // filled up, water too
          Object.assign(c, { y: Math.max(c.y + 1, c.water), id: 'core:grass', water: 0, kind: null })
          break
        case 2: // a pond of one cell
          Object.assign(c, { y: 7, id: 'core:sand', water: 8, kind: 'pond' })
          break
        case 3:
          if (!blocked.delete(i)) blocked.add(i)
          break
        case 4:
          kept.took.set(key, Took.Bush | Took.Bloom)
          break
        case 5:
          kept.growing.set(key, 0)
          break
        case 6:
          kept.planted.add(key)
          break
        case 7: // trodden: the reader finds it by itself
          for (let d = 0; d < 6 && x + d < SIZE; d++) worn.set(i + d, 60 + roll(190))
          reader.worn((a, b) => plots.changed(a, b, by))
      }
      reader.column(x, z)
      plots.changed(x, z, by)
      // several edits may come before the plots are grown, and these a few at a time
      if (n % 3 === 0) for (let k = 0; k < 40; k++) plots.grow(reader.ground, by, count, 2)
    }
    const fresh = new GroundReader(api, cfg, kept)
    fresh.all()
    fresh.ground.edges = reader.ground.edges
    const { rock: _a, ...was } = reader.ground
    const { rock: _b, ...now } = fresh.ground
    expect(was).toEqual(now)
    const whole = new Plots(SIZE, SIZE, region)
    whole.all()
    whole.grow(fresh.ground, by, () => {})
    for (let p = 0; p < whole.meadows.length; p++) expect(plain(plots.meadows[p]!), `plot ${p}`).toEqual(plain(whole.meadows[p]!))
    expect(plots.cells).toEqual(whole.cells)
    // …and far fewer plots were grown for it
    expect(grown / 240).toBeLessThan((plots.cols * plots.rows) / 8)
  })

  it('an edit is answered at once and by itself while the rest wait their turn', async () => {
    const { api } = await land(7)
    const reader = new GroundReader(api, cfg, { took: new Map(), planted: new Set(), growing: new Map(), cleared: new Map() })
    reader.all()
    const by: Growth = { seed: 7, rules, reach: lilyReach(cfg.lily) }
    const plots = new Plots(SIZE, SIZE, 8)
    const laid: number[] = []
    const lay = (p: number) => void laid.push(p)
    plots.all()
    plots.changed(60, 60, by)
    plots.grow(reader.ground, by, lay, 0)
    expect(laid).toContain(plots.at(60, 60))
    expect(laid.length).toBeLessThan(20)
    const first = laid.length
    plots.grow(reader.ground, by, lay, 10)
    expect(laid.length).toBe(first + 10)
    plots.grow(reader.ground, by, lay)
    expect(new Set(laid).size).toBe(plots.cols * plots.rows)
    expect(laid.length).toBe(plots.cols * plots.rows)
  })

  it('together are the meadow grown in one piece', async () => {
    const { api } = await land(7)
    const reader = new GroundReader(api, cfg, { took: new Map(), planted: new Set(), growing: new Map(), cleared: new Map() })
    reader.all()
    const plots = new Plots(SIZE, SIZE, 8)
    plots.all()
    plots.grow(reader.ground, { seed: 7, rules, reach: 9 }, () => {})
    const one = growMeadow(reader.ground, 7, rules)
    const sorted = (ms: Meadow[], k: number) =>
      ms.flatMap((m) => Array.from({ length: m.counts[k]! }, (_, i) => m.items[k]!.slice(i * STRIDE, (i + 1) * STRIDE).join())).sort()
    for (let k = 0; k < KINDS; k++) expect(sorted(plots.meadows, k)).toEqual(sorted([one], k))
  })

  it('grows nothing where someone keeps it clear, and all of it again after', async () => {
    const { api, cols } = await land(7)
    const cleared = new Map<string, ReadonlySet<number>>()
    const reader = new GroundReader(api, cfg, { took: new Map(), planted: new Set(), growing: new Map(), cleared })
    reader.all()
    const by: Growth = { seed: 7, rules: { ...rules, bushNear: 1 }, reach: lilyReach(cfg.lily) }
    const plots = new Plots(SIZE, SIZE, 8)
    const grow = (cells: Iterable<number>) => {
      for (const i of cells) {
        reader.column(i % SIZE, Math.floor(i / SIZE))
        plots.changed(i % SIZE, Math.floor(i / SIZE), by)
      }
      plots.grow(reader.ground, by, () => {})
    }
    plots.all()
    grow([])
    const before = plots.meadows.map(plain)
    const stood = plots.cells.slice()
    const site = new Set(cols.flatMap((c, i) => (!c.water && plots.cells[i] ? [i] : [])).slice(0, 35))
    expect(site.size).toBe(35)
    cleared.set('test:site', site)
    grow(site)
    for (const i of site) expect(plots.cells[i]).toBe(0)
    // …and beside it stands what stood there: no bush comes up as by a wall
    const bushes = (c: number) => c & Took.Bush
    const elsewhere = (cells: Uint8Array) => cells.map((c, i) => (site.has(i) ? 0 : bushes(c)))
    expect(elsewhere(plots.cells)).toEqual(elsewhere(stood))
    cleared.delete('test:site')
    grow(site)
    expect(plots.meadows.map(plain)).toEqual(before)
  })
})
