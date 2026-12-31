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

/** What the places are made of: a floor at once, unless a test takes it away. */
function game(warm: () => Promise<void> = () => Promise.resolve()) {
  const log: string[] = []
  const library = { pending: 0, done: 0 }
  const materialTextures = { pending: 0 }
  const answers: Array<(n: number) => void> = []
  const engineConfig = EngineConfigSchema.parse({ interior: { maxWait: 0.2 } })
  const island = new VoxelWorld()
  island.reset(1, 1, 8)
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
    modelLibrary: { loads: library },
    materialTextures,
    scheduler: {},
    camera: { snap: () => {}, roomZoom: () => null },
    hooks: { tap: () => {}, run: (_: string, wait: number) => wait },
    sessions: { saves: { register: () => {} }, session: { name: '' } },
    world: { island, voxels: island, use: (v: VoxelWorld | null) => void Object.assign(g.world, { voxels: v ?? island }) },
    audio: { setEcho: () => {} },
    events: {
      emit: (name: string, { id }: { id: string | null }) => {
        log.push(`${name} ${renderer.held ? 'held' : 'drawn'}`)
        if (name === 'interior:changed') build(id)
      },
    },
    ui: {
      veil: async () => void log.push('closed'),
      unveil: () => log.push(`opens ${renderer.held ? 'held' : 'drawn'}`),
      askVeiled: () => (log.push('asks'), new Promise((done) => answers.push(done))),
    },
    title: { visible: { value: false }, show: () => ((g.title.visible.value = true), void log.push('title')) },
  } as unknown as Game
  /** What the owner of a place does when one comes in: a floor of stone, everywhere. */
  let build = (id: string | null) => {
    if (!id) return
    const v = g.world.voxels
    for (let x = 0; x < v.sizeX; x++) for (let z = 0; z < v.sizeZ; z++) v.set(v.originX + x, 0, v.originZ + z, 1)
  }
  const transit = new RoomTransit(g)
  /** Frames as the game has them: each draws, unless held. */
  const run = async (n: number) => {
    for (let i = 0; i < n; i++) {
      if (!renderer.held) log.push('picture')
      for (const fn of frames.splice(0)) fn()
      await new Promise((done) => setTimeout(done))
    }
  }
  const actor = { transform: { x: 1, y: 1, z: 1, rotY: 0 } }
  /** Into a room as its door leads: onto its floor. */
  const enter = (id: string) => {
    const a = interiors.area(id)
    return transit.change(actor as never, id, { x: a.x + 2, y: 1, z: a.z + 2, rotY: 0 })
  }
  const till = async (done: () => boolean) => {
    for (let i = 0; i < 400 && !done(); i++) await run(1)
    expect(done()).toBe(true)
  }
  return {
    g,
    log,
    renderer,
    transit,
    run,
    till,
    library,
    materialTextures,
    answers,
    enter,
    builds: (fn: typeof build) => void (build = fn),
    actor: actor as never,
  }
}

it('a room is drawn first when its shaders are linked, and shown when it has been drawn', async () => {
  let warm = () => {}
  const { log, enter, run } = game(() => new Promise((done) => (warm = done)))
  const going = enter('a:room')
  await run(10)
  expect(log).toEqual(['closed', 'picture', 'interior:changed held', 'warm up'])
  warm()
  await run(6)
  await going
  const after = log.slice(log.lastIndexOf('warm') + 1)
  expect(after.slice(0, after.indexOf('opens drawn')).filter((l) => l === 'picture').length).toBeGreaterThanOrEqual(2)
  expect(after).toContain('place:opened drawn')
})

it('the veil stays till the furniture and the walls are there, however long they take while they come', async () => {
  const { log, enter, run, library, materialTextures, transit } = game()
  library.pending = 3
  materialTextures.pending = 1
  const going = enter('a:room')
  for (let i = 0; i < 6; i++) {
    await run(3)
    await new Promise((done) => setTimeout(done, 100))
    // (one more came: nobody is stuck)
    library.done++
    if (library.pending > 1) library.pending--
  }
  expect(transit.changing).toBe(true)
  expect(log).not.toContain('warm up')
  library.pending = 0
  await run(6)
  expect(log).not.toContain('opens drawn')
  materialTextures.pending = 0
  await run(12)
  await going
  expect(log).toContain('opens drawn')
  expect(log).not.toContain('asks')
})

it('what was asked for while the shaders were linked is waited for as well', async () => {
  const t = game(async () => {
    if (t.log.filter((l) => l === 'warm up').length === 1) t.library.pending = 1
  })
  const going = t.enter('a:room')
  await t.run(15)
  expect(t.log).not.toContain('opens drawn')
  t.library.pending = 0
  await t.run(12)
  await going
  expect(t.log.filter((l) => l === 'warm up')).toHaveLength(2)
  expect(t.log).toContain('opens drawn')
})

it('a place that does not come is asked for again, and then opens with what there is', async () => {
  const { log, enter, till, library, answers, transit, g } = game()
  library.pending = 1
  const going = enter('a:room')
  await till(() => answers.length === 1)
  expect(log).not.toContain('opens drawn')
  answers[0]!(0)
  await till(() => !transit.changing)
  await going
  expect(answers).toHaveLength(1)
  expect(g.interiors.current).toBe('a:room')
  expect(log).toContain('opens drawn')
})

it('a place that does not come is left for where one was', async () => {
  const { log, enter, till, library, answers, transit, g, actor } = game()
  library.pending = 1
  const going = enter('a:room')
  await till(() => answers.length === 1)
  // no: back out
  library.pending = 0
  answers[0]!(1)
  await till(() => !transit.changing)
  await going
  expect(g.interiors.current).toBeNull()
  expect((actor as { transform: { x: number } }).transform.x).toBe(1)
  expect(log).toContain('opens drawn')
})

it('a room nobody built is not opened: there is nothing to stand on', async () => {
  const { enter, till, builds, answers, transit, g } = game()
  builds(() => {})
  void enter('a:room')
  await till(() => answers.length === 1)
  answers[0]!(1)
  await till(() => !transit.changing)
  expect(g.interiors.current).toBeNull()
})

it('an island that does not come is tried again, or left for the title', async () => {
  const { log, enter, till, library, answers, transit, actor } = game()
  const into = enter('a:room')
  await till(() => !transit.changing)
  await into
  library.pending = 1
  const out = transit.change(actor, null)
  await till(() => answers.length === 1)
  answers[0]!(1)
  await till(() => !transit.changing)
  await out
  expect(log).toContain('title')
  // (under the title nobody has come anywhere yet)
  expect(log.filter((l) => l.startsWith('place:opened'))).toHaveLength(1)
})

it('sent on while on the way, one ends up where one was sent last, and the veil opens once', async () => {
  const { log, enter, till, transit, g, actor, builds } = game()
  // the owner of the place finds it cannot be laid out, and sends one home
  builds((id) => void (id && transit.change(actor, null)))
  void enter('a:islet')
  await till(() => !transit.changing)
  expect(g.interiors.current).toBeNull()
  expect(log.filter((l) => l.startsWith('opens'))).toHaveLength(1)
  expect(log).not.toContain('asks')
})

it('another island loaded meanwhile ends the way: nobody is put into a room of the one that is gone', async () => {
  let warm = () => {}
  const { log, enter, run, transit, renderer } = game(() => new Promise((done) => (warm = done)))
  const going = enter('a:room')
  await run(10)
  expect(renderer.held).toBe(true)
  transit.reset()
  expect([transit.changing, renderer.held]).toEqual([false, false])
  const before = log.length
  warm()
  await run(6)
  await going
  expect(log.slice(before).filter((l) => l !== 'picture' && l !== 'warm')).toEqual([])
})

it('the same while the veil was still closing', async () => {
  const { log, enter, transit, g, run } = game()
  const going = enter('a:room')
  transit.reset()
  await run(4)
  await going
  expect(g.interiors.current).toBeNull()
  expect(log).not.toContain('interior:changed held')
})

it('the veil waits till the eye knows the light of the place, but not for long', async () => {
  const { log, renderer, transit, run, actor, enter } = game()
  renderer.hdr.seen = false
  const going = enter('a:room')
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
  const { log, renderer, transit, run, enter } = game(() => Promise.reject(new Error('no shaders')))
  const failed = expect(enter('a:room')).rejects.toThrow('no shaders')
  await run(10)
  await failed
  expect(renderer.held).toBe(false)
  expect(log.at(-1)).toMatch(/^opens drawn|picture$/)
  expect(transit.changing).toBe(false)
})

it('comes as near into a room as the room says, but never farther out than it fills the picture', () => {
  const { transit, g } = game()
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
