/**
 * Neighbours' stories, part II (stage 37), as an island plays them: a story of two opens once both arcs are
 * over, a recipe is exchanged for a thing a neighbour needs (and may be told for nothing by the day's lucky
 * roll, once), a story whose tellers moved away goes on by letter, and the day's rolls of a talk are not
 * rolled or given again by another talk, a reload or a change of date.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Entity } from '../../../src/sdk'
import { nothing } from '../../helpers/fakeApi'
import { file, island } from '../../helpers/storyIsland'
import { ofPartTwo } from './parts'

// (put back after every test: `unstubGlobals` in vite.config.ts)
beforeEach(
  () => void vi.stubGlobal('document', { createElement: () => ({ getContext: () => nothing, textContent: '', remove: () => {} }), head: { append: () => {} } }),
)

type Cross = {
  id: string
  host: string
  guest: string
  needs: string[]
  hours: [number, number]
  chapter: { id: string; title: string; reward: { bells: number } }
}
type Exchange = { id: string; villager: string; recipe: string; wants: string; count: number; after: number }
type Saved = { arcs: Record<string, { done: number; started: boolean; ending?: string }>; spots: Record<string, unknown> }
type Bond = {
  get(id: string): unknown
  invite(id: string): boolean
  body(id: string): Entity | undefined
  ids(): string[]
  def(id: string): { personality: string } | undefined
}
type G = ReturnType<typeof island>

const CROSSES = file('stories/stories.crossovers') as unknown as Cross[]
const EXCHANGES = file('stories/stories.exchanges') as unknown as Exchange[]
const short = (id: string) => id.split(':')[1]!
const saved = (g: G) => g.savers['stories']!.save() as Saved
const bond = (g: G) => g.services['villagers:bond'] as Bond
const flags = (g: G, id: string) => g.hooks.run('villagers:flags', [], { id } as never) as unknown as string[]
const labels = (g: G, id: string) => g.choices(id).map(([l]) => l)
/** A whole arc, by the debug command (the talks are skipped, the deeds done). */
async function tell(g: G, arc: string, chapters = 3) {
  for (let i = 0; i < chapters; i++) {
    g.commands['stories']!(['next', short(arc)])
    await g.settle()
  }
}
/** Something that fits what is wanted (a tag gets a thing of its own). */
function thing(g: G, wants: string) {
  if (!wants.startsWith('#')) return wants
  const id = `${wants.slice(1)}_any`
  if (!g.registry('items').has(id)) g.registry('items').register({ id, name: 'x', stack: 1, tags: [wants.slice(1)] } as never, 'test')
  return id
}
const lucky = (chance: number) => ({
  config: {
    onChange: () => {},
    define: (schema: { parse(v: unknown): object }) => ({ ...schema.parse({}), talkGiftChance: chance, talkRecipeChance: chance }),
  },
})

describe('stories of two', () => {
  it('has four, each between a neighbour of part I and one of part II', () => {
    const arcs = file('stories/stories.arcs') as unknown as Array<{ id: string; villager: string; order: number }>
    // (how many there are is pinned with the content: stories-content.test.ts)
    expect(CROSSES.length).toBeGreaterThan(0)
    for (const x of CROSSES) {
      const [host, guest] = [x.host, x.guest].map((v) => arcs.find((a) => a.villager === v)!)
      expect([...x.needs].sort()).toEqual([host!.id, guest!.id].sort())
      expect(ofPartTwo(host!)).toBe(false)
      expect(ofPartTwo(guest!)).toBe(true)
    }
  })
  it('opens once both their own stories are over, is told once, and stays in their talk and their day', async () => {
    const g = island()
    g.start()
    const x = CROSSES[0]!
    bond(g).invite(x.host)
    bond(g).invite(x.guest)
    await tell(g, x.needs[0]!)
    expect(labels(g, x.host).some((l) => l.includes(x.chapter.title))).toBe(false) // one arc is not enough
    expect(() => g.commands['stories']!(['next', short(x.id)])).toThrow(/come first/)
    await tell(g, x.needs[1]!)
    // either of the two tells it
    expect(labels(g, x.host).some((l) => l.includes(x.chapter.title))).toBe(true)
    expect(labels(g, x.guest).some((l) => l.includes(x.chapter.title))).toBe(true)
    expect(flags(g, x.host)).not.toContain(x.id)

    const bells = g.wallet.bells
    const letters = g.letters.length
    g.commands['stories']!(['next', short(x.id)])
    await g.settle()
    expect(saved(g).arcs[x.id]).toMatchObject({ done: 1, started: false })
    expect(g.wallet.bells - bells).toBe(x.chapter.reward.bells)
    expect(g.letters).toHaveLength(letters + 1)
    expect(g.played.at(-1)).toBe(`${x.chapter.id}_close`)
    // both remember it in ordinary talk, and it is not offered again
    expect(flags(g, x.host)).toContain(x.id)
    expect(flags(g, x.guest)).toContain(x.id)
    expect(labels(g, x.host).some((l) => l.includes(x.chapter.title))).toBe(false)
    // the guest spends the hours at the host's place
    const host = (file('stories/stories.arcs') as unknown as Array<{ id: string; villager: string }>).find((a) => a.villager === x.host)!
    expect(saved(g).spots[host.id]).toMatchObject({ x: expect.any(Number), z: expect.any(Number) })
    const at = (hour: number) => g.hooks.run('villagers:activity', 'walk' as never, { id: x.guest, hour } as never) as unknown as string
    expect(at(x.hours[0])).toBe('own')

    g.reload()
    expect(saved(g).arcs[x.id]).toMatchObject({ done: 1 })
    expect(flags(g, x.guest)).toContain(x.id)
    // told again from the start: paid once
    g.commands['stories']!(['reset', short(x.id)])
    g.commands['stories']!(['next', short(x.id)])
    await g.settle()
    expect(g.wallet.bells - bells).toBe(x.chapter.reward.bells)
  })
  it('goes on by letter when both have moved away: a letter once, read and answered without them', async () => {
    const g = island()
    g.start()
    const x = CROSSES[1]!
    bond(g).invite(x.host)
    bond(g).invite(x.guest)
    for (const arc of x.needs) await tell(g, arc)
    // neither lives here now
    const folk = g.savers['villagers']!.save() as { residents: Record<string, unknown> }
    delete folk.residents[x.host]
    delete folk.residents[x.guest]
    g.savers['villagers']!.load(folk)
    expect(bond(g).get(x.host)).toBeNull()
    const archive = g.services['stories:archive'] as { waiting(): number }
    expect(archive.waiting()).toBe(1)
    const before = g.letters.length
    g.day(101)
    expect(g.letters).toHaveLength(before + 1)
    expect(g.letters.at(-1)).toContain(x.chapter.title)
    g.day(102)
    expect(g.letters).toHaveLength(before + 1) // written once
    // read from the journal: the talk plays with nobody there, and the deed can be done and answered
    g.commands['stories']!(['open', short(x.id)])
    await g.settle()
    expect(g.played.at(-1)).toBe(`${x.chapter.id}_open`)
    expect(saved(g).arcs[x.id]).toMatchObject({ done: 0, started: true })
    g.commands['stories']!(['next', short(x.id)])
    await g.settle()
    expect(saved(g).arcs[x.id]).toMatchObject({ done: 1 })
    expect(archive.waiting()).toBe(0)
  })
})

describe('a recipe for a thing they need', () => {
  it('gives every neighbour of part II one, for a thing of their own', () => {
    const arcs = file('stories/stories.arcs') as unknown as Array<{ villager: string; order: number; recipe: string }>
    const two = arcs.filter(ofPartTwo)
    expect(two.length).toBeGreaterThan(0)
    for (const a of two)
      expect(
        EXCHANGES.filter((x) => x.villager === a.villager && x.recipe === a.recipe),
        a.villager,
      ).toHaveLength(1)
    expect(new Set(EXCHANGES.map((x) => x.wants)).size).toBe(EXCHANGES.length)
  })
  it('is offered from its chapter on, takes the thing, tells the recipe once', async () => {
    const g = island()
    g.start()
    const x = EXCHANGES[0]!
    const arc = `stories:${short(x.villager)}`
    bond(g).invite(x.villager)
    const offered = () => labels(g, x.villager).filter((l) => l.startsWith('🔁'))
    await tell(g, arc, x.after - 1)
    expect(offered()).toHaveLength(0)
    await tell(g, arc, 1)
    expect(offered()).toHaveLength(1)
    // nothing to give: they say what they need, and nothing changes hands
    g.choices(x.villager).find(([l]) => l.startsWith('🔁'))![1]()
    await g.settle()
    expect(g.played.at(-1)).toBe(`${x.id}_need`)
    expect(g.known.has(x.recipe)).toBe(false)
    const item = thing(g, x.wants)
    g.pockets.set(item, x.count + 1)
    expect(offered()[0]).toContain('✓')
    g.choices(x.villager).find(([l]) => l.startsWith('🔁'))![1]()
    await g.settle()
    expect(g.played.at(-1)).toBe(`${x.id}_done`)
    expect(g.known.has(x.recipe)).toBe(true)
    expect(g.pockets.get(item)).toBe(1)
    expect(offered()).toHaveLength(0)
  })
  it('may be told for nothing by the lucky roll, and the exchange is then over too', async () => {
    const g = island()
    g.start()
    const x = EXCHANGES[1]!
    bond(g).invite(x.villager)
    const roll = () => g.hooks.run('villagers:recipe', null as never, { id: x.villager } as never) as unknown as string | null
    expect(roll()).toBeNull() // their story has not come to it yet
    await tell(g, `stories:${short(x.villager)}`, x.after)
    expect(roll()).toEqual(expect.stringMatching(/\S/)) // the recipe's name
    expect(g.known.has(x.recipe)).toBe(true)
    expect(roll()).toBeNull()
    expect(labels(g, x.villager).some((l) => l.startsWith('🔁'))).toBe(false)
  })
})

describe('the day’s rolls of a talk', () => {
  const talk = (g: G, id: string) => g.act('villagers:talk', { actor: g.player, target: bond(g).body(id)! })
  const things = (g: G) => [...g.pockets.values()].reduce((a, b) => a + b, 0)
  it('gives a thing once for a date: not on a second talk, after a reload, or on coming back to the date', () => {
    const g = island(lucky(1))
    g.start()
    // (something every character may give, whatever goods the island has)
    g.registry('items').register(
      { id: 'decor:test_piece', name: 'x', stack: 1, price: 10, tags: ['decor:pieces', 'garden:flowers', 'core:fruits'] } as never,
      'test',
    )
    const [a, b] = bond(g).ids()
    talk(g, a!)
    expect(things(g)).toBe(1)
    talk(g, a!)
    expect(things(g)).toBe(1)
    talk(g, b!) // each neighbour has a roll of their own
    expect(things(g)).toBe(2)
    g.reload()
    talk(g, a!)
    expect(things(g)).toBe(2)
    g.day(101)
    talk(g, a!)
    expect(things(g)).toBe(3)
    g.day(100)
    talk(g, a!)
    expect(things(g)).toBe(3)
    g.day(101)
    talk(g, a!)
    expect(things(g)).toBe(3)
  })
  it('gives nothing when the roll does not come up', () => {
    const g = island(lucky(0))
    g.start()
    const told = vi.fn()
    g.hooks.tap('villagers:recipe', (v: unknown) => (told(), v) as never)
    for (const id of bond(g).ids()) talk(g, id)
    expect(things(g)).toBe(0)
    expect(told).not.toHaveBeenCalled()
  })
  it('asks for a recipe apart from the thing, once for a date', () => {
    const g = island(lucky(1))
    g.start()
    const told = vi.fn(() => 'x')
    g.hooks.tap('villagers:recipe', (() => told()) as never)
    const [a] = bond(g).ids()
    talk(g, a!)
    talk(g, a!)
    g.reload()
    talk(g, a!)
    expect(told).toHaveBeenCalledTimes(1)
  })
})

describe('the people of part II over days and reloads', () => {
  it('keeps their mood, character, clothes, request and gifts through a reload and a date changed there and back', () => {
    const g = island()
    g.start()
    const all = (file('stories/stories.arcs') as unknown as Array<{ villager: string; order: number }>).filter(ofPartTwo).map((a) => a.villager)
    expect(all).toHaveLength(8)
    for (const id of all) bond(g).invite(id)
    // (the island takes ten: those who found a place)
    const second = all.filter((id) => bond(g).get(id))
    expect(second.length).toBeGreaterThanOrEqual(7)
    const folk = () => g.savers['villagers']!.save() as { residents: Record<string, Record<string, unknown>> }
    const state = folk()
    for (const id of second)
      Object.assign(state.residents[id]!, { points: 30, gifts: 2, giftDay: 100, request: { item: 'core:apple', count: 2 }, requestDay: 100 })
    g.savers['villagers']!.load(state)
    const was = JSON.parse(JSON.stringify(Object.fromEntries(second.map((id) => [id, folk().residents[id]]))))
    const now = () => JSON.parse(JSON.stringify(Object.fromEntries(second.map((id) => [id, folk().residents[id]]))))
    for (const id of second) expect(was[id].today, id).toMatchObject({ day: 100, mood: expect.any(String) })
    g.reload()
    expect(now()).toEqual(was)
    g.day(101)
    g.day(100)
    expect(now()).toEqual(was)
    for (const id of second)
      expect(bond(g).def(id)!.personality, id).toBe(
        (file('villagers/villagers.villagers') as unknown as Array<{ id: string; personality: string }>).find((v) => v.id === id)!.personality,
      )
  })
})
