/** Through a door: nothing of the new place is drawn before all of it can be, and the veil opens on a whole picture. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import type { Game } from '../../../src/engine/Game'
import { RoomTransit } from '../../../src/engine/session/RoomTransit'
import { Interiors } from '../../../src/engine/world/Interiors'
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'

let frames: Array<() => void> = []
beforeEach(() => {
  vi.stubGlobal('document', { hidden: false })
  vi.stubGlobal('requestAnimationFrame', (fn: () => void) => frames.push(fn))
})
afterEach(() => {
  vi.unstubAllGlobals()
  frames = []
})

function game(warm: () => Promise<void>, painted: Promise<boolean> = Promise.resolve(false)) {
  const log: string[] = []
  const engineConfig = EngineConfigSchema.parse({})
  const island = new VoxelWorld()
  const interiors = new Interiors()
  const renderer = {
    held: false,
    hdr: { seen: true },
    entityRenderer: { snapshot: () => {} },
    chunks: { terrainReady: true, meshedCount: 1, pending: 0, retryFailed: () => {}, recoverStalled: () => {} },
    iso: { glide: () => {} },
    useSpace: () => {},
    warmUp: () => (log.push('warm up'), warm().then(() => void log.push('warm'))),
  }
  const g = {
    engineConfig,
    interiors,
    renderer,
    materialTextures: { ready: () => painted },
    scheduler: {},
    camera: { snap: () => {}, roomZoom: () => null },
    hooks: { tap: () => {}, run: (_: string, wait: number) => wait },
    sessions: { saves: { register: () => {} }, session: { name: '' } },
    world: { island, use: () => {} },
    audio: { setEcho: () => {} },
    events: { emit: (name: string) => log.push(`${name} ${renderer.held ? 'held' : 'drawn'}`) },
    ui: { veil: async () => void log.push('closed'), unveil: () => log.push(`opens ${renderer.held ? 'held' : 'drawn'}`) },
    title: { show: () => {} },
  } as unknown as Game
  const transit = new RoomTransit(g)
  /** Frames as the game has them: each draws, unless held. */
  const run = async (n: number) => {
    for (let i = 0; i < n; i++) {
      if (!renderer.held) log.push('picture')
      for (const fn of frames.splice(0)) fn()
      await new Promise((done) => setTimeout(done))
    }
  }
  return { g, log, renderer, transit, run, actor: { transform: { x: 1, y: 1, z: 1, rotY: 0 } } as never }
}

it('a room is drawn first when its shaders are linked and its walls painted, and shown when it has been drawn', async () => {
  let warm = () => {}
  let paint = (_: boolean) => {}
  const { log, transit, run, actor } = game(() => new Promise((done) => (warm = done)), new Promise((done) => (paint = done)))
  const going = transit.change(actor, 'a:room')
  await run(8)
  expect(log).toEqual(['closed', 'picture', 'interior:changed held', 'warm up'])
  warm()
  await run(3)
  expect(log.at(-1)).toBe('warm')
  paint(true)
  await run(3)
  // once more, for what came meanwhile
  expect(log.at(-1)).toBe('warm up')
  warm()
  await run(6)
  await going
  const after = log.slice(log.lastIndexOf('warm') + 1)
  expect(after.slice(0, after.indexOf('opens drawn')).filter((l) => l === 'picture').length).toBeGreaterThanOrEqual(2)
})

it('the veil waits till the eye knows the light of the place, but not for long', async () => {
  const { log, renderer, transit, run, actor } = game(async () => {})
  renderer.hdr.seen = false
  const going = transit.change(actor, 'a:room')
  await run(20)
  expect(log).not.toContain('opens drawn')
  renderer.hdr.seen = true
  await run(2)
  await going
  expect(log).toContain('opens drawn')
  // an eye that never sees anything
  renderer.hdr.seen = false
  const now = performance.now()
  const back = transit.change(actor, null)
  const state = { gone: false }
  void back.then(() => (state.gone = true))
  while (!state.gone && performance.now() - now < 4000) await run(1)
  expect(state.gone).toBe(true)
})

it('the picture comes back whatever went wrong on the way', async () => {
  const { log, renderer, transit, run, actor } = game(() => Promise.reject(new Error('no shaders')))
  const failed = expect(transit.change(actor, 'a:room')).rejects.toThrow('no shaders')
  await run(8)
  await failed
  expect(renderer.held).toBe(false)
  expect(log.at(-1)).toMatch(/^opens drawn|picture$/)
  expect(transit.changing).toBe(false)
})

it('comes as near into a room as the room says, but never farther out than it fills the picture', () => {
  const { transit, g } = game(() => Promise.resolve())
  const { camera, interior } = g.engineConfig
  const into = (zoom: number | undefined, fills: number) => {
    transit.rooms.set('a:room', { name: '', icon: '', ...(zoom ? { zoom } : {}) })
    ;(g.camera as { roomZoom: () => number }).roomZoom = () => fills
    g.interiors.enter('a:room', { x: 1, y: 1, z: 1, rotY: 0 })
    transit.resume('a:room')
    return camera.zoom
  }
  expect(into(undefined, 2)).toBeGreaterThanOrEqual(interior.minZoom)
  expect(into(2.75, 2)).toBe(2.75)
  expect(into(2.75, 3)).toBe(3)
})
