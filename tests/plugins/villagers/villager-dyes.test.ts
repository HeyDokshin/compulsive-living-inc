/** A saved neighbour is drawn as they are now, not as they were when the save was made. */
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
  expect(npc.model).toMatchObject({ shape: 'skinned', ref: now.ref })
})

it('a body from a save made when they were put together of parts, and of another height, is as they are now; so are its clothes of old', () => {
  const i = island()
  i.start()
  const bodies = (i.api as { entities: { query(c: string): Iterable<Entity> } }).entities.query('villager')
  const npc = [...bodies][0]!
  const [now, shade] = [structuredClone(npc.model!), structuredClone(npc.blobShadow!)]
  // (what the migration makes of a neighbour of that time: `src/engine/save/skinnedBody.ts`)
  npc.model = { shape: 'skinned', ref: 'player:boy', scale: 1.2, size: [1, 1, 1], color: '#fff', anchor: 'bottom' }
  npc.blobShadow = { ...shade, radius: 0.5 }
  i.reload()
  expect(npc.model).toEqual(now)
  expect(npc.blobShadow).toEqual(shade)
})
