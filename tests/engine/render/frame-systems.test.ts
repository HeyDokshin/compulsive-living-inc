/** The engine's own part of a frame: what it does in which order, and what goes on when the drawing fails. */
import { beforeEach, expect, it, vi } from 'vitest'
import type { Game } from '../../../src/engine/Game'
import { HeadlessGame } from '../../../src/engine/headless/HeadlessGame'
import { orQuiet, quiet } from '../../../src/engine/headless/quiet'
import { addFrameSystems } from '../../../src/engine/render/frameSystems'
import { ISLAND_SLOT } from '../../../src/engine/session/oneIsland'

/** One frame, in seconds (the longest the loop lets through). */
const FRAME = 0.25
const AUTOSAVE_MINUTES = 0.05
const FRAMES_TO_AUTOSAVE = (AUTOSAVE_MINUTES * 60) / FRAME

let errors: ReturnType<typeof vi.spyOn>
beforeEach(() => void (errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)))

/** The real clock, sessions, saves and loop of an island that is being played, with `render` for the drawing. */
function playing(render: () => void) {
  const core = new HeadlessGame()
  Object.assign(core, { title: { visible: { value: false }, tick: () => undefined } })
  Object.assign(core.renderer, { render })
  core.sessions.session.demo = false
  core.engineConfig.time.mode = 'scaled'
  core.time.reset()
  core.engineConfig.save.autosaveMinutes = AUTOSAVE_MINUTES
  addFrameSystems(orQuiet(core) as unknown as Game, quiet)
  const frames = (count: number) => {
    for (let i = 0; i < count; i++) core.loop.advance(FRAME)
  }
  const works = (id: string) => core.scheduler.list().find((s) => s.id === id)?.enabled
  return { core, frames, works }
}

it('the drawing fails: it is stopped and told of, the clock goes on and the island is still saved by itself', async () => {
  const { core, frames, works } = playing(() => {
    throw new Error('no picture')
  })
  const saved = vi.fn()
  core.events.on('save:saved', saved)
  const start = core.time.nowMs()

  frames(FRAMES_TO_AUTOSAVE)
  expect(works('engine:render')).toBe(false)
  expect(errors).toHaveBeenCalledWith(expect.objectContaining({ message: 'no picture' }))
  const { scale } = core.engineConfig.time
  expect(core.time.nowMs() - start).toBeCloseTo(FRAMES_TO_AUTOSAVE * FRAME * 1000 * scale)
  await vi.waitFor(() => expect(saved).toHaveBeenCalledTimes(1))

  // …and not only once
  frames(FRAMES_TO_AUTOSAVE)
  await vi.waitFor(() => expect(saved).toHaveBeenCalledTimes(2))
  expect((await core.sessions.storage.read(ISLAND_SLOT))!.meta.playTime).toBe(2 * FRAMES_TO_AUTOSAVE * FRAME)
})

it('a frame goes as it always has: particles, the clock, the picture, then the autosave; the plugins before them all', () => {
  const ran: string[] = []
  const { core, frames } = playing(() => void ran.push('picture'))
  core.scheduler.add({ id: 'test:plugin', phase: 'render', run: () => void ran.push('plugin') }, 'test')
  Object.assign(core, { particles: { update: () => void ran.push('particles') } })
  vi.spyOn(core.time, 'tick').mockImplementation(() => void ran.push('clock'))
  vi.spyOn(core.sessions, 'tick').mockImplementation(() => void ran.push('autosave'))
  frames(2)
  const frame = ['plugin', 'particles', 'clock', 'picture', 'autosave']
  expect(ran).toEqual([...frame, ...frame])
})
