import { describe, expect, it } from 'vitest'
import { GpuNumber, type QueryGl } from '../../../src/engine/render/gpuNumber'

/** A context whose GPU answers only when told to, and which has nothing that waits for it: anything else asked of it throws. */
function fakeGl() {
  const state = { answered: Infinity, lost: false, made: 0, freed: 0, open: null as { n: number; hit: boolean } | null, asked: 0, looks: 0 }
  const gl = {
    ANY_SAMPLES_PASSED: 1,
    QUERY_RESULT_AVAILABLE: 2,
    QUERY_RESULT: 3,
    createQuery: () => ({ n: state.made++, hit: false }),
    deleteQuery: () => void state.freed++,
    beginQuery: (_target: number, q: { n: number; hit: boolean }) => {
      expect(state.open).toBeNull()
      state.open = q
      q.hit = false
      q.n = state.asked++
    },
    endQuery: () => void (state.open = null),
    getQueryParameter: (q: { n: number; hit: boolean }, what: number) => {
      state.looks++
      if (what === 2) return q.n < state.answered
      // an answer read before it is there is one more way to wait
      expect(q.n).toBeLessThan(state.answered)
      return q.hit ? 1 : 0
    },
    isContextLost: () => state.lost,
    flush: () => undefined,
  }
  return { gl: gl as unknown as QueryGl, state }
}
const drawing = (state: ReturnType<typeof fakeGl>['state'], n: number) => (bit: number) => {
  if ((n >> bit) & 1) state.open!.hit = true
}

describe('a number from the GPU', () => {
  it('comes back bit by bit, whatever it is', () => {
    const { gl, state } = fakeGl()
    state.answered = Infinity
    const r = new GpuNumber(10)
    for (const n of [0, 1, 512, 677, 1023]) {
      expect(r.ask(gl, drawing(state, n))).toBe(true)
      expect(r.take()).toBe(n)
      expect(r.take()).toBeNull()
    }
    // (the queries are used again)
    expect(state.made).toBe(10)
  })

  it('is never waited for: a GPU that is behind for ever is looked at once a frame, and no answer is read before it is in', () => {
    const { gl, state } = fakeGl()
    state.answered = 0
    const r = new GpuNumber(10)
    r.ask(gl, drawing(state, 677))
    for (let frame = 0; frame < 1000; frame++) expect(r.take()).toBeNull()
    expect(state.looks).toBe(1000)
    expect(r.pending).toBe(true)
    // one at a time
    expect(r.ask(gl, drawing(state, 1))).toBe(false)
    // some of the answers are not the number
    state.answered = 9
    expect(r.take()).toBeNull()
    state.answered = 10
    expect(r.take()).toBe(677)
  })

  it('no longer wanted, never arrives, and the next may be asked for at once', () => {
    const { gl, state } = fakeGl()
    state.answered = 0
    const r = new GpuNumber(4)
    r.cancel()
    r.ask(gl, drawing(state, 3))
    r.cancel()
    expect(state.freed).toBe(4)
    expect(r.ask(gl, drawing(state, 9))).toBe(true)
    state.answered = Infinity
    expect(r.take()).toBe(9)
    r.dispose()
    expect(state.freed).toBe(8)
  })

  it('is dropped with a lost context, and asked for anew when it is back', () => {
    const { gl, state } = fakeGl()
    state.answered = 0
    const r = new GpuNumber(4)
    r.ask(gl, drawing(state, 3))
    state.lost = true
    expect(r.take()).toBeNull()
    expect(r.pending).toBe(false)
    state.lost = false
    state.answered = Infinity
    expect(r.ask(gl, drawing(state, 5))).toBe(true)
    expect(state.made).toBe(8)
    expect(r.take()).toBe(5)
  })
})
