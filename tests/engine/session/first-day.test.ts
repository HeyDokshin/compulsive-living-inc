/** A new island's first day begins when its title closes, also if the game was closed (or its ground wasn't ready) before that. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ISLAND_SLOT } from '../../../src/engine/session/oneIsland'
import { SessionManager } from '../../../src/engine/session/SessionManager'
import { Title } from '../../../src/engine/session/Title'
import { orQuiet } from '../../../src/engine/headless/quiet'
import type { Game } from '../../../src/engine/Game'
import { clock, headlessIsland, reload, reloadWith, savedOf, service } from '../../helpers/headlessIsland'

beforeEach(() => clock(2026, 5, 1))
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

it('closing the title begins the day of an island that has not had it, once', () => {
  const emit = vi.fn()
  const session = { slot: 'slot1', begin: { intro: true } }
  const events = { emit }
  const sessions = { session, game: { events }, begin: SessionManager.prototype.begin }
  const game = orQuiet({ sessions, ui: { cover: { value: null }, close() {} }, camera: {}, engineConfig: { title: {} }, events })
  Object.assign(game, { entities: { world: { with: () => [] } }, renderer: orQuiet({}) })
  const title = new Title(game as unknown as Game)
  for (let n = 0; n < 2; n++) {
    title.show()
    title.play()
  }
  expect(emit.mock.calls.filter(([name]) => name === 'session:created')).toEqual([['session:created', { slot: 'slot1', intro: true }]])
})

it('an island saved before its first day remembers that it is still to come, and forgets it with the first save after', async () => {
  const g = await headlessIsland()
  const stored = async () => (await g.sessions.storage.read(ISLAND_SLOT))!.meta.begin
  await g.sessions.newGame({ seed: 5 })
  expect(await stored()).toEqual({ intro: true })
  await reload(g)
  expect(g.sessions.session.begin).toEqual({ intro: true })
  delete g.sessions.session.begin
  await reload(g)
  expect([await stored(), g.sessions.session.begin]).toEqual([undefined, undefined])
}, 60_000)

it('loaded on the way to the studio, the character is made after all', async () => {
  const g = await headlessIsland()
  const create = vi.spyOn(service(g, 'wardrobe:atelier'), 'create').mockImplementation(() => undefined)
  await reloadWith(g, 'onboarding', { stage: 'create' })
  expect(savedOf<{ stage: string }>(g, 'onboarding').stage).toBe('create')
  const again = vi.spyOn(service(g, 'wardrobe:atelier'), 'create').mockImplementation(() => undefined)
  g.tick(2)
  expect(create.mock.calls.length + again.mock.calls.length).toBe(1)
}, 60_000)
