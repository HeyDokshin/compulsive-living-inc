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
  Object.assign(g.api.interiors as object, { outdoors: true })
  Object.assign(g.api, {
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
  return { ...g, savers, cell }
}

describe('snow plugin', () => {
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
    again.events.emit('seasons:cover', { snow: 0.6 } as never)
    expect(again.cell(10, 12)).toBe(0)
  })
})
