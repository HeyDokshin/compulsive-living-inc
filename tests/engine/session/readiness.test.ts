/** What could not be had is said once; asked for again and still not there, it keeps nobody out. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Game } from '../../../src/engine/Game'
import { FileLost } from '../../../src/engine/assets/files'
import { Loads } from '../../../src/engine/models/loads'
import { keepAsking, placeReady } from '../../../src/engine/session/readiness'

beforeEach(() => {
  vi.stubGlobal('document', { hidden: false })
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => setTimeout(f))
})
afterEach(() => vi.unstubAllGlobals())

/** A game whose thing asks for its file whenever it is built. */
function game(there: () => boolean, playing = true) {
  const loads = new Loads()
  const ask = () => {
    const file = there() ? Promise.resolve() : Promise.reject(new FileLost('boy.glb: 503'))
    loads.track(file).catch((e: unknown) => loads.isLost(e, () => {}))
  }
  const rebuildAll = vi.fn(ask)
  /** …and characters whose file came and could not be read. */
  const people = vi.fn(() => void (loads.unread = 0))
  const emit = vi.fn()
  const chunks = { pending: 0, terrainReady: true, retryFailed: () => {} }
  const g = {
    modelLibrary: { loads, skinned: { askAgain: people } },
    materialTextures: { pending: 0 },
    renderer: { chunks, warmUp: async () => {}, entityRenderer: { rebuildAll } },
    icons: { clear: vi.fn() },
    portraits: { forget: vi.fn() },
    events: { emit },
    changingPlace: false,
    title: { visible: { value: !playing } },
  } as unknown as Game
  return { g, loads, ask, emit, rebuildAll, people, ready: (again?: boolean) => placeReady(g, { maxWait: 0.05, again }) }
}

it('a place whose file could not be had is late, and whole once the file is there', async () => {
  let there = false
  const { ready, rebuildAll, ask, emit } = game(() => there)
  ask()
  expect(await ready()).toEqual({ state: 'late', missing: ['models'] })
  there = true
  expect(await ready()).toEqual({ state: 'ready' })
  expect(rebuildAll).toHaveBeenCalledTimes(1)
  expect(emit).toHaveBeenCalledWith('models:changed', {}) // (what plugins make of models too)
})

it('a file that is not to be had when the player asks once more either does not keep them out', async () => {
  const { ready, ask } = game(() => false)
  ask()
  expect(await ready()).toEqual({ state: 'late', missing: ['models'] })
  expect(await ready(true)).toEqual({ state: 'ready' })
})

it('what was lost on the way to somewhere else does not open a place that lacks its things', async () => {
  const { ready, ask } = game(() => false)
  ask()
  expect((await ready()).state).toBe('late')
  expect((await ready()).state).toBe('late')
})

it('walls nobody paints keep nobody out either, once the player has asked again', async () => {
  const { g, ready } = game(() => true)
  Object.assign(g.materialTextures, { pending: 1 })
  expect(await ready()).toEqual({ state: 'late', missing: ['walls'] })
  expect(await ready(true)).toEqual({ state: 'ready' })
})

it('nor does a file that never answers', async () => {
  const { ready, loads } = game(() => true)
  void loads.track(new Promise(() => {}))
  expect(await ready()).toEqual({ state: 'late', missing: ['models'] })
  expect(await ready(true)).toEqual({ state: 'ready' })
})

it('what is lost in the middle of play is asked for by and by, and not for ever', async () => {
  vi.useFakeTimers()
  try {
    const { g, ask, rebuildAll } = game(() => false)
    keepAsking(g)
    ask()
    await vi.advanceTimersByTimeAsync(19_000)
    expect(rebuildAll).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(2_000)
    expect(rebuildAll).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(3_600_000)
    expect(rebuildAll).toHaveBeenCalledTimes(4)
  } finally {
    vi.useRealTimers()
  }
})

it('a character whose file could not be read keeps nobody out, and is asked for again by itself', async () => {
  vi.useFakeTimers()
  try {
    const { g, loads, people, rebuildAll } = game(() => true)
    keepAsking(g)
    loads.missed(new Error('out of memory'), () => {})
    expect([loads.lost, loads.unread]).toEqual([0, 1])
    await vi.advanceTimersByTimeAsync(21_000)
    expect(people).toHaveBeenCalledTimes(1)
    expect(rebuildAll).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(3_600_000)
    expect(people).toHaveBeenCalledTimes(1)
  } finally {
    vi.useRealTimers()
  }
})
