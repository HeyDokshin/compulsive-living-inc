/** The fruit: one shape in the hand and on the ground, a light copy of it on the branch (tools/models/fruit.py). */
import { describe, expect, it } from 'vitest'
import { ModelDefSchema, type ModelDef } from '../../../src/engine/models/defs'
import { buildMade } from '../../../src/engine/models/made'
import { SEASON_CANOPY } from '../../../src/plugins/nature/kinds'
import { repoJson5 } from '../../helpers/content'
import { madeCorners } from '../../helpers/made'

const modelsOf = (pack: string) => repoJson5<unknown[]>(`content/${pack}/models.json5`).map((d) => ModelDefSchema.parse(d))
const all = new Map([...modelsOf('items'), ...modelsOf('nature')].map((d) => [d.id, d]))
const items = ['items', 'nature'].flatMap(
  (pack) => repoJson5<{ entries: { id: string; model: string; tags?: string[] }[] }>(`content/${pack}/items.json5`).entries,
)
const hanging = [...all.values()].filter((d) => d.id.startsWith('nature:fruit_'))
const weigh = (d: ModelDef) => buildMade(d.made!, { chars: Object.keys(d.palette), fine: 1 }).reduce((n, g) => n + g.data.index.length / 3, 0)

describe('fruit', () => {
  it('are thirteen kinds, each made of its own shapes', () => {
    expect(hanging.length).toBe(13)
    const shapes = hanging.map((d) => JSON.stringify(d.made!.shapes))
    expect(new Set(shapes).size).toBe(13)
  })

  it.each(hanging.map((d) => [d.id, d] as const))('%s is a light copy of the fruit that lies', (id, hung) => {
    const lying = all.get(id.replace('nature:fruit_', 'core:'))!
    expect(lying.made, lying.id).toBeDefined()
    expect(
      items.some((i) => i.model === lying.id && i.tags?.includes('core:fruits')),
      lying.id,
    ).toBe(true)
    // (a crown holds dozens: the near one of the ground would cost four times as much)
    expect(weigh(hung)).toBeLessThanOrEqual(500)
    expect(weigh(lying)).toBeLessThanOrEqual(2600)
    // of the same colours, one draw call a tree
    const colours = Object.values(lying.palette)
    expect(Object.values(hung.palette).every((c) => colours.includes(c))).toBe(true)
    // a tree's palette (the leaves of the season) goes to all that hangs on it: a fruit has none of its letters
    const leaves = new Set(Object.values(SEASON_CANOPY).flatMap((c) => Object.keys(c)))
    expect(Object.keys(hung.palette).filter((k) => leaves.has(k))).toEqual([])
    expect(buildMade(hung.made!, { chars: Object.keys(hung.palette), fine: 1 }).length).toBe(1)
    // it hangs by its top, as the rigs of the trees count (content/nature/rigs.json5)
    const { min, size } = madeCorners(hung)
    // (to a sixth of a voxel: a fiftieth of a block)
    expect(Math.abs(min[1])).toBeLessThan(0.15)
    expect(Math.abs(min[1] + size[1] - 1.75)).toBeLessThan(0.15)
  })
})
