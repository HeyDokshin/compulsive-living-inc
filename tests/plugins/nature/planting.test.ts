/** Trees of a new island by its zones: groves and glades, rows in an orchard, a tree for each landmark — and room about them. */
import { readFileSync } from 'node:fs'
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import { Config } from '../../../src/plugins/nature/config'
import { TreeSchema, type TreeKind } from '../../../src/plugins/nature/kinds'
import { type Planned, scatter } from '../../../src/plugins/nature/scatter'
import { ZONES } from '../../../src/plugins/terrain/gen'
import { island, SIZE } from '../terrain/terrainIsland'

const kinds = (JSON5.parse(readFileSync('content/nature/nature.trees.json5', 'utf8')) as unknown[]).map((k) => TreeSchema.parse(k) as TreeKind)
const cfg = Config.parse({})
const zonesOf = (zones: Uint8Array, landmarks: readonly never[]) => ({
  zoneAt: (x: number, z: number) => {
    const zone = ZONES[zones[Math.floor(x) + Math.floor(z) * SIZE] ?? 0]!
    return zone === 'none' ? null : zone
  },
  landmarks: () => landmarks,
})

async function planted(seed: number) {
  const { data, ctx } = await island(seed)
  const zones = zonesOf(data.plan.zones, data.plan.landmarks as never)
  const plan: Planned = scatter(ctx, cfg, { kinds, grows: (b) => b === 'core:grass', sand: (b) => b === 'core:sand', edge: 1, zones })
  return { data, zones, plan, surface: ctx.surface, height: ctx.heightMap }
}

/** Clark and Evans: 1 — by chance, under it — in clumps, over it — evenly. */
function evenness(trees: ReadonlyArray<{ x: number; z: number }>, cells: number): number {
  let sum = 0
  for (const a of trees) sum += Math.min(...trees.filter((b) => b !== a).map((b) => Math.hypot(a.x - b.x, a.z - b.z)))
  return sum / trees.length / (0.5 / Math.sqrt(trees.length / cells))
}

const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1)

describe('trees by zones', () => {
  it('stand in groves with open ground between them, as many as the island can be drawn with', async () => {
    const even: number[] = []
    for (const seed of SEEDS) {
      const { data, plan, surface } = await planted(seed)
      const grass = data.land.reduce((n, v, i) => n + (v && !data.river[i] && surface[i] === 'core:grass' ? 1 : 0), 0)
      even.push(evenness(plan.trees, grass))
      const fruit = plan.trees.filter((t) => kinds.find((k) => k.id === t.kind)!.fruitItem).length
      if (process.env.SHOW)
        console.log(
          seed,
          'trees',
          plan.trees.length,
          'fruit',
          fruit,
          'even',
          even.at(-1)!.toFixed(2),
          'wood',
          plan.wood.map((w) => w.what[0]).join(''),
          data.plan.landmarks.map((l) => l.kind).join(),
          plan.trees.filter((t) => t.old).length,
        )
    }
    expect(even.reduce((a, b) => a + b) / even.length).toBeLessThan(0.75)
  }, 60_000)
})
