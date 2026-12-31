/** The scenes plugin failed to start: no scene is playing then, so the shop's door still leads out and visitors still leave. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GamePlugin } from '../../src/engine/Game'
import { headless, type HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import type { Visitors } from '../../src/plugins/visitors'

const plugins = Object.values(import.meta.glob<{ default: GamePlugin }>('../../src/plugins/*/index.{ts,tsx}', { eager: true })).map((m) => m.default)
const contentFiles = import.meta.glob<string>('../../content/**/*.json5', { eager: true, query: '?raw', import: 'default' })
const configFiles = import.meta.glob<string>('../../config/*.json5', { eager: true, query: '?raw', import: 'default' })

beforeEach(() => vi.stubGlobal('getComputedStyle', () => ({ fontFamily: '' })))
afterEach(() => void vi.unstubAllGlobals())

const run = (game: HeadlessGame, id: string, dt: number) =>
  game.scheduler
    .list()
    .find((s) => s.id === id)!
    .run({ dt, time: 0 } as never)

describe.each([
  ['with the scenes plugin', (_id: string) => true],
  ['without the scenes plugin', (id: string) => id !== 'scenes'],
])('%s', (_name, keep) => {
  // (one island for all three: each leaves the next what it needs)
  let game: HeadlessGame
  beforeAll(async () => {
    game = await headless({ plugins: plugins.filter((p) => keep(p.id)), contentFiles, configFiles, island: { seed: 7 } })
  }, 30_000)

  it('the old keeper is only asked for a word where he can say one', () => {
    const talk = game.registries.get('interactions').get('lighthouse:efim') as unknown as { when(ctx: unknown): boolean }
    expect(talk.when({})).toBe(keep('scenes'))
  })

  it('a visitor with nothing more to do is gone once far away', () => {
    const me = game.entities.world.entities.find((e) => e.player)!.transform!
    const people = game.services.get<Visitors>('visitors:people')
    people.put('kapa', { x: me.x + 40, y: me.y, z: me.z, rotY: 0 })
    expect(people.get('kapa')).toBeTruthy()
    run(game, 'visitors:leave', 1)
    expect(people.get('kapa')).toBeUndefined()
  })

  it('walking into the doorway of the shop leads out of it', () => {
    expect(game.plugins.isLoaded('shop')).toBe(true)
    const me = game.entities.world.entities.find((e) => e.player)!.transform!
    // in, as the game does it, less the veil and the wait for the picture
    game.interiors.enter('shop:room', { ...me })
    game.transit.openSpace('shop:room')
    game.events.emit('interior:changed', { id: 'shop:room' })
    const a = game.interiors.area('shop:room')
    // the one open cell of the front wall
    const cells = Array.from({ length: a.w * a.d }, (_, i) => ({ x: a.x + (i % a.w), z: a.z + a.d - 1 - Math.floor(i / a.w) }))
    const door = cells.find(({ x, z }) => game.world.getBlock(x, 8, z) === 'shop:floor' && game.world.getBlock(x, 9, z) !== 'shop:wall')!
    Object.assign(me, { x: door.x + 0.5, z: door.z - 0.5 })
    run(game, 'shop:shopRoom', 0.1)
    expect(game.transit.changing).toBe(false)
    for (let k = 0; k < 10 && !game.transit.changing; k++) {
      me.z = door.z + k / 10
      run(game, 'shop:shopRoom', 0.1)
    }
    expect(game.transit.changing).toBe(true)
  })
})
