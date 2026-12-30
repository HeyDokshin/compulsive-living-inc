/** What could not be had is said once; asked for again and still not there, it keeps nobody out. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Game } from '../../../src/engine/Game'
import { FileLost } from '../../../src/engine/assets/files'
import { Loads } from '../../../src/engine/models/loads'
import { placeReady } from '../../../src/engine/session/readiness'

beforeEach(() => {
  vi.stubGlobal('document', { hidden: false })
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => setTimeout(f))
})
afterEach(() => vi.unstubAllGlobals())

/** A game whose thing asks for its file whenever it is built. */
function game(there: () => boolean) {
  const loads = new Loads()
  const ask = () => {
    const file = there() ? Promise.resolve() : Promise.reject(new FileLost('boy.glb: 503'))
    loads.track(file).catch((e: unknown) => loads.isLost(e, () => {}))
  }
  const rebuildAll = vi.fn(ask)
  const chunks = { pending: 0, terrainReady: true, retryFailed: () => {} }
  const g = { modelLibrary: { loads }, materialTextures: { pending: 0 }, renderer: { chunks, warmUp: async () => {}, entityRenderer: { rebuildAll } } }
  ask()
  return { ready: (again?: boolean) => placeReady(g as unknown as Game, { maxWait: 1, again }), rebuildAll }
}

it('a place whose file could not be had is late, and whole once the file is there', async () => {
  let there = false
  const { ready, rebuildAll } = game(() => there)
  expect(await ready()).toEqual({ state: 'late', missing: ['models'] })
  there = true
  expect(await ready()).toEqual({ state: 'ready' })
  expect(rebuildAll).toHaveBeenCalledTimes(1)
})

it('a file that is not to be had when the player asks once more either does not keep them out', async () => {
  const { ready } = game(() => false)
  expect(await ready()).toEqual({ state: 'late', missing: ['models'] })
  expect(await ready(true)).toEqual({ state: 'ready' })
})

it('what was lost on the way to somewhere else does not open a place that lacks its things', async () => {
  const { ready } = game(() => false)
  expect((await ready()).state).toBe('late')
  expect((await ready()).state).toBe('late')
})
