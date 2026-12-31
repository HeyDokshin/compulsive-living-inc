/**
 * An island of the time when people were put together of voxels, opened now: whoever has an owner (a neighbour, a tourist,
 * a guest of the fair, somebody of the story, the hero) is as their owner makes them today, whoever has none is somebody still.
 */
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import type { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import { ISLAND_SLOT } from '../../src/engine/session/oneIsland'
import type { Entity } from '../../src/sdk'
import type { VillagerDef } from '../../src/plugins/villagers'
import { clock, having, headlessIsland, playerOf, savedOf, service } from '../helpers/headlessIsland'

const PLAIN = { size: [1, 1, 1], color: '#fff', anchor: 'bottom' }
const chibi = (head: string) => ({ ...PLAIN, shape: 'rig', ref: 'core:chibi', scale: 1.1 / 12, palette: { s: '#123456', t: '#654321' }, parts: { head } })
const OUTFIT_GONE = 'villagers:outfit_lantern'

let g: HeadlessGame
let told: string
let tourist: VillagerDef
const defs = () => g.registries.get<VillagerDef>('villagers:villagers')
const here = (part: string): Entity[] => having(g, part)

beforeAll(async () => {
  clock(2026, 5, 1) // (a day of beetles, with Bruno on the plaza)
  g = await headlessIsland()
  g.tick(200)
  service(g, 'visitors:people').put('mira', { ...playerOf(g).transform!, rotY: 0 }, { stay: true })
  for (const part of ['villager', 'guest', 'visitor']) if (!here(part).length) throw new Error(`no ${part} on this island to be put into the old save`)
  const residents = Object.keys(savedOf<{ residents: object }>(g, 'villagers').residents)
  // (one who carries nothing of their own: what the outfit gave them must leave their hand)
  told = residents.find((id) => !defs().get(id)!.prop)!
  tourist = defs()
    .all()
    .find((v) => !residents.includes(v.id))!

  await g.sessions.save()
  const save = (await g.sessions.storage.read(ISLAND_SLOT))!
  const at = { ...playerOf(g).transform }
  for (const { components: c } of save.entities) {
    if (c.villager || c.guest || c.visitor) c.model = chibi('villagers:head_fox')
    if (c.player) c.model = { ...PLAIN, shape: 'rig', ref: 'core:chibi', skin: 'player:maggie', palette: { h: '#aa3311' } }
    if ((c.villager as { id?: string } | undefined)?.id === told) (c.inventory as { slots: object[] }).slots[1] = { id: 'villagers:prop_lantern', count: 1 }
  }
  const uids = save.entities.map((e) => e.components.uid as number)
  const put = (part: object, i: number) =>
    save.entities.push({ components: { uid: Math.max(...uids) + 1 + i, transform: at, model: chibi('events:head_badger'), ...part } })
  ;[{ tourist: { id: tourist.id } }, { lightkeeper: {} }, { introActor: { role: 'osya' } }, { name: 'nobody’s' }].forEach(put)
  save.components.model = 3
  const { residents: saved, tourists } = save.plugins.villagers!.data as { residents: Record<string, { outfit?: string }>; tourists: object }
  saved[told]!.outfit = OUTFIT_GONE
  Object.assign(tourists, { here: { id: tourist.id, until: 1e6 } })
  await g.sessions.storage.write(save)
  await g.sessions.load()
  g.tick(200)
}, 60_000)
afterAll(() => void vi.useRealTimers())

it('nobody is a rig any more, and every one of them has a model there is', () => {
  const people = g.entities.world.entities.filter((e) => e.biped || e.name === 'nobody’s')
  expect(people.length).toBeGreaterThan(4)
  for (const { model, name } of people) {
    expect(model, name).toMatchObject({ shape: 'skinned' })
    expect(g.models.get(model!.ref!)?.skinned, `${name}: ${model!.ref}`).toBeDefined()
  }
  expect(g.scheduler.list().filter((s) => !s.enabled)).toEqual([])
})

it('the neighbours and the tourist are drawn as they are today', () => {
  const all = [...here('villager').map((e) => [e, e.villager!.id] as const), ...here('tourist').map((e) => [e, e.tourist!.id] as const)]
  expect(all.map(([, id]) => id)).toContain(tourist.id)
  for (const [e, id] of all) {
    const v = defs().get(id)!
    expect(e.model, id).toMatchObject({ ref: v.skin, scale: v.scale ?? 1 })
    expect(e.model!.palette!.s, id).toBe(v.colors.s)
    expect(e.blobShadow?.radius ?? 0.38 * (v.scale ?? 1), id).toBeCloseTo(0.38 * (v.scale ?? 1))
  }
})

it('in an outfit that is gone one is as one always is, with nothing of it left in the hand', () => {
  const npc = here('villager').find((e) => e.villager!.id === told)!
  expect(npc.model!.wear).toBeUndefined()
  expect(npc.inventory!.slots.map((s) => s?.id)).toEqual([expect.stringContaining('can')])
  expect(npc.inventory!.equipped).toBeNull()
})

it('the guest is set up anew; whoever of the story is not about just now is gone', () => {
  expect(here('guest').map((e) => e.model)).toEqual([{ ...PLAIN, shape: 'skinned', ref: 'events:bruno' }])
  for (const part of ['visitor', 'introActor', 'lightkeeper']) expect(here(part), part).toEqual([])
})

it('the hero keeps the body and its dyes', () => {
  expect(playerOf(g).model).toEqual({ ...PLAIN, shape: 'skinned', ref: 'player:maggie', palette: { h: '#aa3311' } })
})

it('one whom nobody claims is somebody like them, in the colours of the model', () => {
  const [one] = g.entities.world.entities.filter((e) => e.name === 'nobody’s')
  expect(one!.model).toEqual({ ...PLAIN, shape: 'skinned', ref: 'events:bruno', scale: 1.1 })
})
