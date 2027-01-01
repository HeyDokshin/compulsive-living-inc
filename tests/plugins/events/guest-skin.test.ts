/**
 * The guest of a fair on the plaza: drawn by the model the content names, eyes on
 * whoever comes up, and turned about by the talk while there is one. The real events plugin over a fake island.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import events, { type GuestDef } from '../../../src/plugins/events'
import type { Entity } from '../../../src/sdk'
import { fakeGame, nothing, STAND } from '../../helpers/fakeApi'
import { clock, having, headlessIsland, reload } from '../../helpers/headlessIsland'

type System = { id: string; run(ctx: { dt: number }): void }

/** How wide the one skinned character of these tests is. */
const WIDE = { side: 0.46, front: 0.4 }
/** What a talk adds to the way one faces. */
const ASIDE = 0.4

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
    render: { models: { breadth: (m: { ref?: string }) => (m.ref === 'events:bruno' ? WIDE : null) } },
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
  g.registry('events:guests').register({ id: 'events:bruno', name: 'Бруно', animal: 'барсук', skin: 'events:bruno', ...guest } as never, 'test')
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
  it('comes in the body the content names, in the colours it was made in, with a shadow as wide as it is', () => {
    const { bruno } = fair()
    expect(bruno.model).toEqual({ shape: 'skinned', ref: 'events:bruno', size: [1, 1, 1], color: '#fff', anchor: 'bottom' })
    expect(bruno.blobShadow!.radius).toBe(WIDE.side)
  })

  it('is not there at all without one', () => {
    expect(() => fair({ skin: undefined })).toThrow(/skin/)
  })

  it('has the habits the content gives, or those of everyone', () => {
    const own = { tempo: 1.2, moves: { scratch: 0 } }
    const { bruno, habits } = fair({ habits: own })
    expect(habits).toEqual([[bruno, own]])
    expect(fair().habits.map(([, h]) => h)).toEqual([null])
  })

  it('looks at the player who comes up and no longer when they leave', () => {
    const { bruno, player, stand, gazes } = fair()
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
    const { bruno, stand } = fair()
    stand(3, 0, 1)
    expect(bruno.transform!.rotY).toBeGreaterThan(0.1)
    expect(bruno.transform!.rotY).toBeLessThan(Math.PI / 4)
  })

  it('leaves the turning to the talk while theirs is open, and looks at the player while it is somebody else’s', () => {
    let partner: unknown = null
    const talk = { active: true, with: (who: unknown) => who === partner, cheat: (rotY: number) => rotY + ASIDE }
    const { bruno, stand } = fair({}, talk)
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
    expect(bruno!.model!.ref).toBe('events:bruno')
    expect(bruno!.model!.palette).toBeUndefined()
    expect(bruno!.blobShadow!.radius).toBe(def!.skinned!.wide!.side)
    await reload(g)
    expect(g.scheduler.list().filter((s) => !s.enabled)).toEqual([])
    g.tick(200)
    expect(having(g, 'guest')).toHaveLength(1)
  }, 60_000)
})
