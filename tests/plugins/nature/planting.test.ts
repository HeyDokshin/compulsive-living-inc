/** Trees of a new island by its zones: groves and glades, rows in an orchard, a tree for each landmark — and room about them. */
import { readFileSync } from 'node:fs'
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import { Config } from '../../../src/plugins/nature/config'
import { TreeSchema, type TreeKind } from '../../../src/plugins/nature/kinds'
import type { Ground } from '../../../src/plugins/nature/planting'
import { scatter } from '../../../src/plugins/nature/scatter'
import { ZONES } from '../../../src/plugins/terrain/gen'
import { island, SIZE } from '../terrain/terrainIsland'

const kinds = (JSON5.parse(readFileSync('content/nature/nature.trees.json5', 'utf8')) as unknown[]).map((k) => TreeSchema.parse(k) as TreeKind)
const kindOf = (id: string) => kinds.find((k) => k.id === id)!
const cfg = Config.parse({})
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1)

async function planted(seed: number, zoned = true) {
  const { data, ctx } = await island(seed)
  const zones: Ground['zones'] = {
    zoneAt: (x, z) => {
      const zone = ZONES[data.plan.zones[Math.floor(x) + Math.floor(z) * SIZE] ?? 0]!
      return zone === 'none' ? null : zone
    },
    landmarks: () => data.plan.landmarks,
  }
  const on = { kinds, grows: (b: string) => b === 'core:grass', sand: (b: string) => b === 'core:sand', edge: 1, zones: zoned ? zones : null }
  return { data, zones, ctx, plan: scatter(ctx, cfg, on) }
}

const away = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z)
/** Clark and Evans: 1 — by chance, under it — in clumps, over it — evenly. */
function evenness(trees: ReadonlyArray<{ x: number; z: number }>, cells: number): number {
  const sum = trees.reduce((n, a) => n + Math.min(...trees.filter((b) => b !== a).map((b) => away(a, b))), 0)
  return sum / trees.length / (0.5 / Math.sqrt(trees.length / cells))
}
const mean = (list: readonly number[]) => list.reduce((a, b) => a + b, 0) / list.length

describe('trees by zones', () => {
  it('stand in groves with open ground between them, and as many as an island can be drawn with', async () => {
    const all: number[] = []
    const wild: number[] = []
    for (const seed of SEEDS) {
      const { data, plan, ctx, zones } = await planted(seed)
      const grass = (zone?: string) =>
        data.land.reduce(
          (n, v, i) => n + (v && !data.river[i] && ctx.surface[i] === 'core:grass' && (!zone || zones.zoneAt(i % SIZE, Math.floor(i / SIZE)) !== zone) ? 1 : 0),
          0,
        )
      expect(plan.trees.length, `seed ${seed}`).toBeGreaterThan(90)
      expect(plan.trees.length, `seed ${seed}`).toBeLessThan(230)
      const fruit = plan.trees.filter((t) => kindOf(t.kind).fruitItem).length
      expect(fruit, `seed ${seed}: fruit trees`).toBeGreaterThan(15)
      expect(fruit, `seed ${seed}: fruit trees`).toBeLessThan(75)
      all.push(evenness(plan.trees, grass()))
      // (an orchard is in rows, as it should be)
      wild.push(
        evenness(
          plan.trees.filter((t) => zones.zoneAt(t.x, t.z) !== 'orchard'),
          grass('orchard'),
        ),
      )
    }
    expect(mean(wild)).toBeLessThan(0.78)
    expect(mean(all)).toBeLessThan(0.86)
  }, 90_000)

  it('stand on dry ground off the brink, one to a cell, and leave the green open', async () => {
    for (const seed of SEEDS.slice(0, 12)) {
      const { plan, zones, ctx } = await planted(seed)
      const cells = new Set(plan.trees.map((t) => `${t.x},${t.z}`))
      expect(cells.size).toBe(plan.trees.length)
      for (const t of plan.trees) {
        const i = ctx.index(t.x, t.z)
        expect(ctx.surface[i]).toBe('core:grass')
        expect(ctx.waterMap[i]!).toBeLessThanOrEqual(ctx.heightMap[i]!)
        expect(t.y).toBe(ctx.heightMap[i])
        if (!t.shore) for (const j of [i + 1, i - 1, i + SIZE, i - SIZE]) expect(ctx.heightMap[j]!, `seed ${seed}: ${t.x},${t.z}`).toBeGreaterThanOrEqual(t.y)
      }
      const green = plan.trees.filter((t) => zones.zoneAt(t.x, t.z) === 'green')
      expect(green.length, `seed ${seed}: on the green`).toBeLessThan(8)
    }
  }, 60_000)

  it('the island’s own fruit grows in the orchard, willows by the water, pines and spruces on the heights', async () => {
    const by = new Map<string, Map<string, number>>()
    for (const seed of SEEDS) {
      const { plan, zones } = await planted(seed)
      for (const t of plan.trees) {
        const zone = zones.zoneAt(t.x, t.z)
        if (!zone) continue
        const m = by.get(zone) ?? by.set(zone, new Map()).get(zone)!
        const kind = zone === 'orchard' ? (kindOf(t.kind).fruitItem ? 'fruit' : 'wild') : t.kind
        m.set(kind, (m.get(kind) ?? 0) + 1)
      }
    }
    const share = (zone: string, ...ids: string[]) => {
      const m = by.get(zone)!
      return ids.reduce((n, id) => n + (m.get(id) ?? 0), 0) / [...m.values()].reduce((a, b) => a + b)
    }
    expect(share('orchard', 'fruit')).toBeGreaterThan(0.9)
    expect(share('wetland', 'nature:willow')).toBeGreaterThan(0.6)
    expect(share('heights', 'nature:pine', 'nature:spruce', 'nature:juniper')).toBeGreaterThan(0.7)
    expect(share('wood', 'nature:willow', 'nature:sakura')).toBeLessThan(0.02)
  }, 60_000)

  it('each landmark has the tree it is known by: an old one alone in its clearing, one on the islet of a lake, one on the highest rock in the sea', async () => {
    const seen = { old_tree: 0, lake: 0, stacks: 0 }
    for (const seed of SEEDS) {
      const { plan, zones, ctx } = await planted(seed)
      expect(plan.trees.filter((t) => t.old).length).toBe(zones.landmarks().filter((l) => l.kind === 'old_tree').length)
      for (const l of zones.landmarks()) {
        if (l.kind === 'old_tree') {
          const old = plan.trees.find((t) => t.old)!
          expect(away(old, l)).toBeLessThan(l.r / 2 + 1)
          expect(kindOf(old.kind).aged).toBeDefined()
          for (const t of plan.trees) if (t !== old) expect(away(t, l), `seed ${seed}`).toBeGreaterThanOrEqual(l.r)
          seen.old_tree++
        }
        // (some lakes have an islet)
        const islet = Array.from({ length: SIZE * SIZE }, (_, i) => i).filter(
          (i) => away({ x: i % SIZE, z: Math.floor(i / SIZE) }, l) < l.r * 0.5 && ctx.waterMap[i]! <= ctx.heightMap[i]!,
        )
        if (l.kind === 'lake' && islet.length > 4) {
          expect(plan.trees.filter((t) => islet.includes(ctx.index(t.x, t.z))).length, `seed ${seed}`).toBe(1)
          seen.lake++
        }
        if (l.kind === 'stacks') seen.stacks += plan.trees.filter((t) => !zones.zoneAt(t.x, t.z)).length
      }
    }
    expect(seen.old_tree).toBeGreaterThan(8)
    expect(seen.lake).toBeGreaterThan(5)
    expect(seen.stacks).toBeGreaterThan(5)
  }, 60_000)

  it('stumps and logs lie in the woods, driftwood on the sand of the dunes, each on one level and in nothing’s cell', async () => {
    const lies = { stump: 0, log: 0, drift: 0 }
    for (const seed of SEEDS.slice(0, 12)) {
      const { plan, zones, ctx } = await planted(seed)
      const trees = new Set(plan.trees.map((t) => ctx.index(t.x, t.z)))
      const taken = new Set<number>()
      for (const w of plan.wood) {
        const cells = [[w.x, w.z], ...(w.what === 'stump' ? [] : [w.along === 'x' ? [w.x + 1, w.z] : [w.x, w.z + 1]])].map(([x, z]) => ctx.index(x!, z!))
        for (const i of cells) {
          expect(ctx.heightMap[i]).toBe(w.y)
          expect(ctx.surface[i]).toBe(w.what === 'drift' ? 'core:sand' : 'core:grass')
          expect(trees.has(i) || taken.has(i)).toBe(false)
          taken.add(i)
        }
        if (w.what === 'drift') expect(zones.zoneAt(w.x, w.z)).toBe('dunes')
        lies[w.what]++
      }
    }
    for (const n of Object.values(lies)) expect(n).toBeGreaterThan(20)
  }, 60_000)

  it('are the same for a seed; land without zones is planted alike all over, with nothing lying about', async () => {
    const { plan } = await planted(7)
    expect((await planted(7)).plan).toEqual(plan)
    const plain = (await planted(7, false)).plan
    expect(plain.wood).toEqual([])
    expect(plain.trees.some((t) => t.old)).toBe(false)
    expect(plain.trees.length).toBeGreaterThan(50)
  }, 60_000)
})
