/**
 * Snow as a plugin: the shovel clears a cell, the cleared map is saved with the island and read back,
 * and new snow buries what was cleared.
 */
import { describe, expect, it } from 'vitest'
import snow from '../../../src/plugins/snow'
import { fakeGame } from '../../helpers/fakeApi'

type Saver = { version: number; save(): unknown; load(d: unknown): void }

function withSnow() {
  const g = fakeGame()
  const savers: Saver[] = []
  let shown: Uint8Array | null = null
  // (the plugin's own settings, as it reads them)
  let cfg!: { bury: number }
  Object.assign(g.api, {
    placement: { sizeX: 64, sizeZ: 64 },
    config: { define: (schema: { parse(v: unknown): typeof cfg }) => (cfg = schema.parse({})) },
    save: { hasData: false, register: (s: Saver) => void savers.push(s) },
    render: {
      ground: {
        layer: (_id: string, l: { map: { data: Uint8Array } } | null) => void (shown = l?.map.data ?? null),
        layerChanged: () => {},
        // half a block of snow everywhere: thicker than the rim, so only the cell itself is cleared
        snowDepth: () => 0.5,
      },
    },
  })
  g.load(snow)
  const cell = (x: number, z: number) => shown![x + z * 64]
  return { ...g, savers, cell, cfg: () => cfg }
}

describe('snow plugin', () => {
  it('cells kept swept are partly bare as long as they are, whatever snow comes', () => {
    const g = withSnow()
    const cover = g.services['snow:cover'] as { swept(id: string, cells: ReadonlySet<number> | null): void }
    cover.swept('decking:boards', new Set([5 + 5 * 64]))
    expect(g.cell(5, 5)).toBeGreaterThan(50)
    expect(g.cell(5, 5)).toBeLessThan(255)
    expect(g.cell(6, 5)).toBe(0)
    g.events.emit('seasons:cover', { snow: 0.2, ice: 0, litter: 0 })
    g.events.emit('seasons:cover', { snow: 1, ice: 0, litter: 0 })
    expect(g.cell(5, 5)).toBeGreaterThan(50)
    cover.swept('decking:boards', null)
    expect(g.cell(5, 5)).toBe(0)
  })

  it('whatever digs takes the snow off its cell, a mod’s spade too; other actions leave it', () => {
    const g = withSnow()
    const acts = g.registry('interactions')
    acts.register({ id: 'spade:dig', tags: ['core:digs'] } as never, 'spade')
    acts.register({ id: 'spade:pat' } as never, 'spade')
    g.events.emit('interaction:performed', { id: 'spade:pat', ctx: { x: 4, z: 4 } } as never)
    expect(g.cell(4, 4)).toBe(0)
    g.events.emit('interaction:performed', { id: 'spade:dig', ctx: { x: 4, z: 4 } } as never)
    expect(g.cell(4, 4)).toBe(255)
    // trodden round the hole, not cleared
    expect(g.cell(5, 4)).toBeGreaterThan(0)
    expect(g.cell(5, 4)).toBeLessThan(255)
  })

  it('a cleared cell stays clear through a save, and new snow buries it', () => {
    const g = withSnow()
    const ctx = { x: 10, z: 12 }
    const clear = g.registry('interactions').get('snow:clear') as unknown as { when(c: unknown): boolean }
    expect(clear.when(ctx)).toBe(true)
    g.act('snow:clear', ctx)
    expect(clear.when(ctx)).toBe(false) // nothing left to clear there
    expect(g.cell(10, 12)).toBe(255)
    expect(g.cell(11, 12)).toBe(0)

    const saved = JSON.parse(JSON.stringify(g.savers[0]!.save()))
    const again = withSnow()
    again.savers[0]!.load(saved)
    expect(again.cell(10, 12)).toBe(255)
    expect(again.cell(11, 12)).toBe(0)

    // the cover as it is, then it snows more
    again.events.emit('seasons:cover', { snow: 0.3 } as never)
    expect(again.cell(10, 12)).toBe(255)
    // a little more is not enough to bury it; as much as buries it is
    again.events.emit('seasons:cover', { snow: 0.3 + again.cfg().bury / 2 } as never)
    expect(again.cell(10, 12)).toBeGreaterThan(0)
    again.events.emit('seasons:cover', { snow: 0.3 + again.cfg().bury * 1.5 } as never)
    expect(again.cell(10, 12)).toBe(0)
  })
})
