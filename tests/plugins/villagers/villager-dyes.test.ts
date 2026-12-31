/** A saved neighbour is drawn in the colours they have now, not in those the save was made with. */
import { expect, it } from 'vitest'
import type { Entity } from '../../../src/sdk'
import { island } from '../../helpers/storyIsland'

it('a body from a save takes the colours their neighbour has today', () => {
  const i = island()
  i.start()
  const [id] = i.bond().ids()
  const npc = [...(i.api as { entities: { query(c: string): Iterable<Entity> } }).entities.query('villager')].find((e) => e.villager!.id === id)!
  const now = structuredClone(npc.model!)
  // (as before their models were dyed: colours of the rig underneath, which nobody saw)
  npc.model = { ...now, palette: { s: '#c99a66', u: '#e29a9a', p: '#e29a9a' } }
  i.reload()
  expect(npc.model.palette).toEqual(now.palette)
  expect(npc.model).toMatchObject({ parts: now.parts, skin: now.skin })
})
