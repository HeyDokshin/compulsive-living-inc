/** On a real island everyone who stands about gets the habits the content gives them, newly come or out of a save. */
import { afterEach, expect, it, vi } from 'vitest'
import type { Entity, Services } from '../../src/sdk'
import type { Habits } from '../../src/shared/idle'
import { clock, having, headlessIsland, reload, service } from '../helpers/headlessIsland'

afterEach(() => void vi.useRealTimers())

it('neighbours, a guest of the fair, Mira, Kapa and Osya', async () => {
  clock(2026, 5, 1) // (a day of beetles, with Bruno on the plaza)
  const g = await headlessIsland()
  const told = new Map<Entity, Habits | null>()
  // (a load sets the plugins up anew: listen to the service as it is offered again)
  const provide = g.services.provide.bind(g.services)
  vi.spyOn(g.services, 'provide').mockImplementation((name, impl, owner) => {
    if (name !== 'characters:pose') return provide(name, impl, owner)
    const pose = impl as Services['characters:pose']
    return provide(name, { ...pose, habits: (e: Entity, h: Habits | null) => (told.set(e, h), pose.habits(e, h)) }, owner)
  })
  await reload(g)
  g.tick(200)
  const get = <T>(registry: string, id: string) => g.registries.get<{ id: string }>(registry as never).get(id) as T | undefined

  const neighbours = having(g, 'villager')
  expect(neighbours.length).toBeGreaterThan(0)
  for (const e of neighbours) {
    const { personality } = get<{ personality: string }>('villagers:villagers', e.villager!.id)!
    const own = get<{ habits?: Habits }>('villagers:personalities', personality)!.habits
    expect(own).toBeTruthy()
    expect(told.get(e), e.name).toEqual(own)
  }
  const [bruno] = having(g, 'guest')
  expect(told.get(bruno!)).toEqual(get<{ habits?: Habits }>('events:guests', 'events:bruno')!.habits)
  expect(told.get(bruno!)!.moves!.peer).toBeGreaterThan(1)

  const people = service(g, 'visitors:people')
  expect(told.get(people.put('mira', { x: 5, y: 5, z: 5, rotY: 0 })!)!.tempo).toBeLessThan(1)
  for (const [i, id] of ['kapa', 'osya'].entries()) expect(told.get(people.put(id, { x: 6 + i, y: 5, z: 5, rotY: 0 })!)?.moves, id).toBeTruthy()

  // a tourist is a neighbour who may yet be one: of a character too
  const tourist = g.entities.spawn({ transform: { x: 5, y: 5, z: 5, rotY: 0 }, tourist: { id: 'villagers:bublik' } } as never)
  expect(told.get(tourist)).toEqual(
    get<{ habits?: Habits }>('villagers:personalities', get<{ personality: string }>('villagers:villagers', 'villagers:bublik')!.personality)!.habits,
  )
}, 60_000)
