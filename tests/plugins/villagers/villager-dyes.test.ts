/** A saved neighbour is drawn as they are now, not as they were when the save was made. */
import { expect, it } from 'vitest'
import type { Entity } from '../../../src/sdk'
import { file, island } from '../../helpers/storyIsland'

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

it('a body from a save made before they had a thing of their own has it on after loading, under a scarf of that day too', () => {
  const i = island()
  i.start()
  const bodies = (i.api as { entities: { query(c: string): Iterable<Entity> } }).entities.query('villager')
  // a cook: his hat is on whatever else he wears
  i.commands.villagers!(['add', 'pirozhok'])
  const cook = () => [...bodies].find((e) => e.villager!.id === 'villagers:pirozhok')!
  expect(cook().model!.wear).toMatchObject({ hat: 'worn:chef_hat' })
  const now = structuredClone(cook().model!)
  const scarf = now.wear!.wrap
  cook().model = { ...now, wear: scarf ? { wrap: scarf } : undefined }
  i.reload()
  expect(cook().model).toEqual(now)
})

it('a scarf of the day goes over all whose model has a place for it, their own things staying on', () => {
  const i = island()
  for (const pack of ['villagers', 'workshops', 'events']) for (const m of file(`${pack}/models`)) i.registry('models').register(m as never, 'test')
  for (const o of file('villagers/villagers.outfits')) i.registry('villagers:outfits').register(o as never, 'test')
  i.start()
  const bodies = (i.api as { entities: { query(c: string): Iterable<Entity> } }).entities.query('villager')
  const wear = (who: string) => {
    if (!i.bond().ids().includes(`villagers:${who}`)) i.commands.villagers!(['add', who])
    i.commands.villagers!(['outfit', who, 'sea'])
    return [...bodies].find((e) => e.villager!.id === `villagers:${who}`)!.model!.wear
  }
  const wrap = 'wardrobe:neck_scarf_striped'
  expect(wear('plombir')).toEqual({ wrap })
  expect(wear('ugu')).toEqual({ wrap })
  // (what they have round the neck is put aside for it)
  expect(wear('kudryashka')).toEqual({ wrap })
  expect(wear('shishka')).toEqual({ wrap })
  expect(wear('tuchka')).toEqual({ back: 'worn:cape', wrap })
  // hers is part of her: it is dyed, and nothing is put over it
  expect(wear('murka')).toEqual({ glasses: 'worn:loupe' })
})
