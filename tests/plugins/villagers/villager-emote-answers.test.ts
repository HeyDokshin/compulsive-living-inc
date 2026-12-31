/** Who answers the player's emote: a neighbour who can see it — out of doors, or the host in their own room. */
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import type { GamePlugin } from '../../../src/engine/Game'
import { headless } from '../../../src/engine/headless/HeadlessGame'
import type { Entity } from '../../../src/engine/types'

const plugins = Object.values(import.meta.glob<{ default: GamePlugin }>('../../../src/plugins/*/index.{ts,tsx}', { eager: true })).map((m) => m.default)
const contentFiles = import.meta.glob<string>('../../../content/**/*.json5', { eager: true, query: '?raw', import: 'default' })
const configFiles = import.meta.glob<string>('../../../config/*.json5', { eager: true, query: '?raw', import: 'default' })

type Someone = Entity & { transform: NonNullable<Entity['transform']>; villager?: { id: string }; villagerHome?: { id: string } }

// (one island and one evening for all of them: out of doors, in the room, and the island opened in it)
let at: Awaited<ReturnType<typeof atHome>>
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 12))
  at = await atHome()
}, 60_000)
afterAll(() => void vi.useRealTimers())

/** One who is in and awake, the player before their door, and what is shown over their head from now on. */
async function atHome() {
  const game = await headless({ plugins, contentFiles, configFiles, island: { seed: 7 } })
  game.tick(50)
  const all = () => game.entities.world.entities as Someone[]
  const bond = game.services.get<{ ids(): string[]; def(id: string): { personality: string } }>('villagers:bond')
  const people = game.registries.get('villagers:personalities' as never) as unknown as { get(id: string): { schedule: Array<[number, number, string]> } }
  const hourOf = (v: string) => people.get(bond.def(v).personality).schedule.find((s) => s[2] === 'home')?.[0]
  const id = bond.ids().find((v) => hourOf(v) !== undefined)!
  vi.setSystemTime(new Date(2026, 5, 1, hourOf(id), 30))
  game.tick(6000) // they walk home
  const home = all().find((e) => e.villagerHome?.id === id)!.transform
  const body = all().find((e) => e.villager?.id === id)!.transform
  expect([body.x, body.z]).toEqual([home.x, home.z])
  const me = all().find((e) => e.player)!
  Object.assign(me.transform, { x: home.x, z: home.z + 2.6 })

  const shown: string[] = []
  game.events.on(
    'emotes:shown' as never,
    (({ entity, id: emote }: { entity: Someone; id: string }) => {
      if (entity.villager?.id === id && emote !== 'emotes:sleepy') shown.push(emote)
    }) as never,
  )
  const wave = () => {
    shown.length = 0
    game.services.get<{ show(e: Entity, id: string): void }>('emotes:show').show(me, 'emotes:hello')
  }
  const room = `villagers:home_${id.split(':')[1]}`
  /** In and out as the game does it, less the veil and the wait for the picture. */
  const enter = () => {
    game.interiors.enter(room, { ...me.transform })
    game.transit.openSpace(room)
    game.events.emit('interior:changed', { id: room })
    Object.assign(me.transform, { x: body.x, y: body.y, z: body.z + 2 })
  }
  const leave = () => {
    const back = game.interiors.exit()!
    game.transit.openSpace(null)
    Object.assign(me.transform, back)
    game.events.emit('interior:changed', { id: null })
  }
  return { game, wave, shown, enter, leave }
}

it('nobody answers through the walls of their house', () => {
  const { game, wave, shown } = at
  wave()
  game.tick(100)
  expect(shown).toEqual([])
}, 60_000)

it('the host answers in the room, not after the player has gone out', () => {
  const { game, wave, shown, enter, leave } = at
  enter()
  wave()
  game.tick(100)
  expect(shown).toHaveLength(1)
  // waved at on the way out: the answer stays behind
  wave()
  leave()
  game.tick(100)
  expect(shown).toEqual([])
}, 60_000)

it('the host answers also on an island opened in their room', async () => {
  const { game, shown, enter } = at
  enter()
  expect(await game.sessions.save()).not.toBeNull()
  await game.sessions.load()
  expect(game.interiors.current).toBeTruthy()
  const all = game.entities.world.entities as Someone[]
  const me = all.find((e) => e.player)!
  shown.length = 0
  game.services.get<{ show(e: Entity, id: string): void }>('emotes:show').show(me, 'emotes:hello')
  game.tick(100)
  expect(shown).toHaveLength(1)
}, 60_000)
