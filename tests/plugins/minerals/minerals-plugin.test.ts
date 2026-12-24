/**
 * Minerals as a plugin: a blow at a rock now and then brings out a mineral of the collection, found by
 * whoever struck it, where it was struck.
 */
import { describe, expect, it } from 'vitest'
import minerals from '../../../src/plugins/minerals'
import { fakeGame } from '../../helpers/fakeApi'

function withMinerals() {
  const g = fakeGame()
  const asked: string[] = []
  const found: Array<{ actor: unknown; id: string; at: unknown }> = []
  // the plugin's own settings, as it reads them
  let cfg!: { chance: number }
  Object.assign(g.api.config as object, { define: (schema: { parse(v: unknown): typeof cfg }) => (cfg = schema.parse({})) })
  g.services['collection:catalog'] = {
    pick: (kind: string) => (asked.push(kind), { id: `minerals:${kind}_one` }),
    celebrate: (actor: unknown, id: string, at: unknown) => void found.push({ actor, id, at }),
  }
  g.load(minerals)
  const hit = (roll: number) => {
    g.roll(roll)
    g.events.emit('nature:rock_hit', { actor: 'me', at: { x: 3, y: 5, z: 4 } } as never)
    g.roll(null)
  }
  return { hit, asked, found, cfg }
}

describe('minerals plugin', () => {
  it('a lucky blow finds a mineral for whoever struck, an ordinary one finds nothing', () => {
    const m = withMinerals()
    expect(m.cfg.chance).toBeGreaterThan(0)
    expect(m.cfg.chance).toBeLessThan(1)
    m.hit(m.cfg.chance) // a roll of the chance itself is one too high
    expect(m.found).toEqual([])
    m.hit(m.cfg.chance / 2)
    expect(m.asked).toEqual(['mineral'])
    expect(m.found).toEqual([{ actor: 'me', id: 'minerals:mineral_one', at: { x: 3, y: 5, z: 4 } }])
  })
})
