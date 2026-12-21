/**
 * Minerals as a plugin: a blow at a rock now and then brings out a mineral of the collection, found by
 * whoever struck it, where it was struck.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import minerals from '../../../src/plugins/minerals'
import { fakeGame } from '../../helpers/fakeApi'

afterEach(() => vi.restoreAllMocks())

function withMinerals() {
  const g = fakeGame()
  const asked: string[] = []
  const found: Array<{ actor: unknown; id: string; at: unknown }> = []
  g.services['collection:catalog'] = {
    pick: (kind: string) => (asked.push(kind), { id: `minerals:${kind}_one` }),
    celebrate: (actor: unknown, id: string, at: unknown) => void found.push({ actor, id, at }),
  }
  g.load(minerals)
  const hit = (roll: number) => {
    vi.spyOn(Math, 'random').mockReturnValue(roll)
    g.events.emit('nature:rock_hit', { actor: 'me', at: { x: 3, y: 5, z: 4 } } as never)
    vi.restoreAllMocks()
  }
  return { hit, asked, found }
}

describe('minerals plugin', () => {
  it('a lucky blow finds a mineral for whoever struck, an ordinary one finds nothing', () => {
    const m = withMinerals()
    m.hit(0.5) // the default chance is 9 %
    expect(m.found).toEqual([])
    m.hit(0.05)
    expect(m.asked).toEqual(['mineral'])
    expect(m.found).toEqual([{ actor: 'me', id: 'minerals:mineral_one', at: { x: 3, y: 5, z: 4 } }])
  })
})
