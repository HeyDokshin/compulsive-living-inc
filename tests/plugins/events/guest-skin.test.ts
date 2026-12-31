/**
 * The guest of a fair on the plaza: a skinned body when the content names one (else the voxel figure), eyes on
 * whoever comes up, and turned about by the talk while there is one. The real events plugin over a fake island.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ModelDefSchema } from '../../../src/engine/models/defs'
import { dyeRules } from '../../../src/engine/models/skinDye'
import events, { type GuestDef } from '../../../src/plugins/events'
import type { Entity } from '../../../src/sdk'
import { repoJson5 } from '../../helpers/content'
import { fakeGame, nothing, STAND } from '../../helpers/fakeApi'
import { clock, having, headlessIsland, reload } from '../../helpers/headlessIsland'

type System = { id: string; run(ctx: { dt: number }): void }

/** How wide the one skinned character of these tests is. */
const WIDE = { side: 0.46, front: 0.4 }
/** What a talk adds to the way one faces. */
const ASIDE = 0.4
const { entries: guests } = repoJson5<{ entries: GuestDef[] }>('content/events/events.guests.json5')
const models = repoJson5<{ id: string; skinned?: object }[]>('content/events/models.json5')

function fair(guest: Partial<GuestDef> = {}, talk?: object) {
  const g = fakeGame()
  const systems: System[] = []
  const gazes: Array<[Entity, unknown]> = []
  const habits: Array<[Entity, unknown]> = []
  Object.assign(g.time, { now: () => ({ month: 5, day: 1, weekday: 1, year: 2026, dayIndex: g.time.dayIndex }) })
  Object.assign(g.api, {
    config: { define: (s: { parse(v: unknown): unknown }) => s.parse({ force: 'events:fair' }), onChange: () => {} },
    systems: { add: (s: System) => void systems.push(s) },
    placement: { sizeX: 64, sizeZ: 64, relax: () => ({ x: 32, z: 40 }) },
    render: { models: { breadth: (m: { skin?: string }) => (m.skin === 'events:bruno' ? WIDE : null) } },
  })
  g.services['decor:pieces'] = nothing
  g.services['characters:pose'] = {
    set: () => {},
    gaze: (e: Entity, at: unknown) => void gazes.push([e, at]),
    habits: (e: Entity, h: unknown) => void habits.push([e, h]),
  }
  if (talk) g.services['cutscene:talk'] = { conversation: () => {}, ...talk }
  g.load(events)
  g.registry('events:calendar').register({ id: 'events:fair', name: 'Ярмарка', guest: 'events:bruno' } as never, 'test')
  g.registry('events:guests').register(
    { id: 'events:bruno', name: 'Бруно', animal: 'барсук', head: 'events:head_badger', colors: { s: '#5a5a64' }, ...guest } as never,
    'test',
  )
  const run = (id: string) => systems.find((s) => s.id === id)!.run({ dt: 0.1 })
  run('calendar')
  const bruno = [...g.entities].find((e) => e.guest)!
  /** The player stands so far from the guest (blocks), and a second goes by. */
  const player = g.player(1)
  const stand = (dx: number, dz: number, frames = 10) => {
    Object.assign(player.transform!, { x: bruno.transform!.x + dx, y: STAND, z: bruno.transform!.z + dz })
    for (let i = 0; i < frames; i++) run('guest')
  }
  return { bruno, player, stand, gazes, habits }
}

afterEach(() => void vi.useRealTimers())

describe('a guest of the fair', () => {
  it('comes in the skinned body, with a shadow as wide as it is', () => {
    const { bruno } = fair({ skin: 'events:bruno' })
    expect(bruno.model!.skin).toBe('events:bruno')
    expect(bruno.model!.parts).toEqual({ head: 'events:head_badger' }) // what is shown should the body be missing
    expect(bruno.blobShadow!.radius).toBe(WIDE.side)
  })

  it('comes as the voxel figure when the content has no skin', () => {
    const { bruno } = fair()
    expect('skin' in bruno.model!).toBe(false)
    expect(bruno.model!.parts).toEqual({ head: 'events:head_badger' })
    expect(bruno.model!.palette).toEqual({ s: '#5a5a64' })
    expect(bruno.blobShadow!.radius).toBe(0.34)
  })

  it.each(guests.filter((x) => x.skin).map((x) => [x.name, x] as const))('%s in the skinned body keeps the colours it was made in', (_, def) => {
    const { model } = fair({ ...def, id: 'events:bruno' }).bruno
    const { skinned } = ModelDefSchema.parse({ id: def.skin, skinned: models.find((m) => m.id === def.skin)!.skinned })
    expect(model!.skin).toBe(def.skin)
    expect(dyeRules(skinned!, model!.palette, model!.clothing)).toEqual([])
  })

  it('has the habits the content gives, or those of everyone', () => {
    const own = { tempo: 1.2, moves: { scratch: 0 } }
    const { bruno, habits } = fair({ habits: own })
    expect(habits).toEqual([[bruno, own]])
    expect(fair().habits.map(([, h]) => h)).toEqual([null])
  })

  it('looks at the player who comes up and no longer when they leave', () => {
    const { bruno, player, stand, gazes } = fair({ skin: 'events:bruno' })
    stand(3, 0)
    expect(gazes.at(-1)![0]).toBe(bruno)
    expect(gazes.at(-1)![1]).toBe(player.transform)
    expect(bruno.transform!.rotY).toBeCloseTo(Math.PI / 2)
    stand(0, 20)
    expect(gazes.at(-1)![0]).toBe(bruno)
    expect(gazes.at(-1)![1]).toBeNull()
    expect(bruno.transform!.rotY).toBeCloseTo(Math.PI / 2) // stays as they were
  })

  it('turns to them, not in one frame', () => {
    const { bruno, stand } = fair({ skin: 'events:bruno' })
    stand(3, 0, 1)
    expect(bruno.transform!.rotY).toBeGreaterThan(0.1)
    expect(bruno.transform!.rotY).toBeLessThan(Math.PI / 4)
  })

  it('leaves the turning to the talk while theirs is open, and looks at the player while it is somebody else’s', () => {
    let partner: unknown = null
    const talk = { active: true, with: (who: unknown) => who === partner, cheat: (rotY: number) => rotY + ASIDE }
    const { bruno, stand } = fair({ skin: 'events:bruno' }, talk)
    partner = bruno
    stand(3, 0)
    expect(bruno.transform!.rotY).toBeCloseTo(Math.PI / 2 + ASIDE)
    partner = {} // a neighbour next to them
    stand(3, 0)
    expect(bruno.transform!.rotY).toBeCloseTo(Math.PI / 2)
  })

  it('Bruno comes to a real island in his own body, and the island is saved with him on it', async () => {
    clock(2026, 5, 1) // (a day of beetles, with him on the plaza)
    const g = await headlessIsland()
    g.tick(200)
    const [bruno] = having(g, 'guest')
    const def = g.registries.get<{ id: string; skinned?: { wide?: { side: number } } }>('models').get('events:bruno')
    expect(bruno!.model!.skin).toBe('events:bruno')
    expect(bruno!.model!.palette).toBeUndefined()
    expect(bruno!.blobShadow!.radius).toBe(def!.skinned!.wide!.side)
    await reload(g)
    expect(g.scheduler.list().filter((s) => !s.enabled)).toEqual([])
    g.tick(200)
    expect(having(g, 'guest')).toHaveLength(1)
  }, 60_000)
})
