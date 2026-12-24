import { describe, expect, it } from 'vitest'
import { PassTimer, type TimerGl } from '../../../src/engine/render/passTimer'

const TIME = 0x88bf
const DISJOINT = 0x8fbb
const AVAILABLE = 0x8867
const RESULT = 0x8866

/**
 * A GL that times each query by what the test "draws" while it is open, and answers `lag` frames later.
 * `overlap`: as on Metal, where a query answers with the time since the frame's commands began.
 */
function fakeGl(opts: { ext?: boolean; lag?: number; overlap?: boolean } = {}) {
  const lag = opts.lag ?? 1
  let ids = 0
  let frame = 0
  /** What the GPU has worked since the frame began. */
  let since = 0
  let open: { id: number; ns: number; frame: number } | null = null
  const done = new Map<number, { ns: number; frame: number }>()
  const log = { created: 0, deleted: 0, begun: 0, ended: 0, asked: 0, read: 0, errors: [] as string[] }
  const state = { disjoint: false }
  const gl: TimerGl = {
    QUERY_RESULT_AVAILABLE: AVAILABLE,
    QUERY_RESULT: RESULT,
    getExtension: (name) => (opts.ext === false || name !== 'EXT_disjoint_timer_query_webgl2' ? null : { TIME_ELAPSED_EXT: TIME, GPU_DISJOINT_EXT: DISJOINT }),
    createQuery: () => (log.created++, { id: ++ids }),
    deleteQuery: (q) => (log.deleted++, void done.delete((q as { id: number }).id)),
    beginQuery: (target, q) => {
      if (target !== TIME) log.errors.push('wrong target')
      if (open) log.errors.push('a query was begun inside another')
      log.begun++
      open = { id: (q as { id: number }).id, ns: 0, frame }
    },
    endQuery: () => {
      if (!open) return void log.errors.push('a query was ended that was not begun')
      log.ended++
      done.set(open.id, { ns: opts.overlap ? since : open.ns, frame: open.frame })
      open = null
    },
    getQueryParameter: (q, what) => {
      const r = done.get((q as { id: number }).id)
      if (what === AVAILABLE) return (log.asked++, !!r && frame - r.frame >= lag)
      if (!r || frame - r.frame < lag) log.errors.push('a result was read before it was ready')
      log.read++
      return r?.ns ?? 0
    },
    getParameter: (what) => (what === DISJOINT ? state.disjoint : null),
  }
  return {
    gl,
    log,
    state,
    /** The GPU works `ms` for whatever query is open. */
    work: (ms: number) => {
      since += ms * 1e6
      if (open) open.ns += ms * 1e6
    },
    next: () => {
      frame++
      since = 0
    },
    get open() {
      return !!open
    },
  }
}

/** One frame: shadows inside the scene, then the scene, then two full-screen passes, then the glass. */
function frame(t: PassTimer, g: ReturnType<typeof fakeGl>, ms: [number, number, number, number]) {
  t.begin(1)
  t.pass(0)
  g.work(ms[0])
  t.pass(1)
  g.work(ms[1])
  t.pass(2)
  g.work(ms[2] / 2)
  t.pass(2)
  g.work(ms[2] / 2)
  t.pass(3)
  g.work(ms[3])
  t.end()
  g.next()
}

/** A timer that also times the passes (as `profile` asks). */
function splitting(g: ReturnType<typeof fakeGl>, keep?: number): PassTimer {
  const t = new PassTimer(g.gl, 4, keep)
  t.byPass = true
  t.start()
  return t
}

describe('GPU time of a frame', () => {
  it('is one query round the whole frame while nobody asks for the passes', () => {
    const g = fakeGl()
    const t = new PassTimer(g.gl, 4)
    t.start()
    for (let i = 0; i < 6; i++) frame(t, g, [1, 4, 2, 0.5])
    expect(g.log.begun).toBe(6)
    const r = t.read()
    expect(r.frames).toBe(5) // the last frame's answer has not come yet
    expect(r.total[0]).toBeCloseTo(7.5, 6)
    expect(r.passes).toEqual([[], [], [], []])
    expect(t.meanMs).toBeCloseTo(7.5, 6)
    expect(t.lastMs).toBeCloseTo(7.5, 6)
    expect(g.log.errors).toEqual([])
  })

  it('stays true where queries overlap (Metal: each answers from the start of the frame), passes asked for or not', () => {
    const g = fakeGl({ overlap: true })
    const t = splitting(g)
    for (let i = 0; i < 9; i++) frame(t, g, [1, 4, 2, 0.5])
    const r = t.read()
    expect(r.frames).toBe(4) // the frames timed by pass whose answers have come
    expect(r.total.filter((ms) => Math.abs(ms - 7.5) >= 1e-6)).toEqual([])
    expect(t.meanMs).toBeCloseTo(7.5, 6)
    // the passes add up to more than there was: the report can tell by that
    expect(r.passes.reduce((sum, p) => sum + p[0]!, 0)).toBeGreaterThan(15)
  })
})

describe('GPU time by pass', () => {
  it('times the passes of every other frame, and the whole of the ones between', () => {
    const g = fakeGl()
    const t = splitting(g)
    expect(t.supported).toBe(true)
    for (let i = 0; i < 7; i++) frame(t, g, [1, 4, 2, 0.5])
    const r = t.read()
    expect(g.log.errors).toEqual([])
    expect(r.frames).toBe(3)
    expect(r.passes.map((p) => p.length)).toEqual([3, 3, 3, 3])
    expect(r.passes.map((p) => p[0])).toEqual([1, 4, 2, 0.5])
    expect(r.total[0]).toBeCloseTo(7.5, 6)
  })

  it('opens one query for a run of the same pass, never one inside another', () => {
    const g = fakeGl()
    const t = splitting(g)
    frame(t, g, [1, 1, 1, 1])
    // scene (opened by begin), shadows, scene, post (both full-screen passes in one), glass
    expect(g.log.begun).toBe(5)
    expect(g.log.ended).toBe(5)
    expect(g.log.errors).toEqual([])
    expect(g.open).toBe(false)
  })

  it('uses the same queries again instead of making new ones every frame', () => {
    const g = fakeGl()
    const t = splitting(g)
    for (let i = 0; i < 4; i++) frame(t, g, [1, 1, 1, 1])
    const made = g.log.created
    for (let i = 0; i < 50; i++) frame(t, g, [1, 1, 1, 1])
    expect(g.log.created).toBe(made)
  })

  it('says so when the browser has no timer, and asks the GPU nothing', () => {
    const g = fakeGl({ ext: false })
    const t = new PassTimer(g.gl, 4)
    t.start()
    frame(t, g, [1, 1, 1, 1])
    expect(t.supported).toBe(false)
    expect(t.read().frames).toBe(0)
    expect(t.meanMs).toBe(0)
    expect(g.log.created + g.log.begun + g.log.asked).toBe(0)
  })

  it('does nothing while nobody measures', () => {
    const g = fakeGl()
    const t = new PassTimer(g.gl, 4)
    frame(t, g, [1, 1, 1, 1])
    expect(g.log.created + g.log.begun).toBe(0)
  })

  it('stops without waiting for the GPU: what is pending is dropped unread', () => {
    const g = fakeGl({ lag: 3 })
    const t = splitting(g)
    frame(t, g, [1, 1, 1, 1])
    frame(t, g, [1, 1, 1, 1])
    t.begin(1)
    t.pass(0) // stopped in the middle of a frame
    const asked = g.log.asked
    t.stop()
    expect(g.log.asked).toBe(asked)
    expect(g.log.read).toBe(0)
    expect(g.open).toBe(false)
    expect(g.log.deleted).toBe(g.log.created)
    expect(g.log.errors).toEqual([])
    // the rest of that frame, and frames after, touch nothing
    t.pass(1)
    t.end()
    frame(t, g, [1, 1, 1, 1])
    expect(g.log.deleted).toBe(g.log.created)
    expect(g.open).toBe(false)
  })

  it('throws away frames the GPU says were disturbed', () => {
    const g = fakeGl()
    const t = new PassTimer(g.gl, 4)
    t.start()
    frame(t, g, [9, 9, 9, 9])
    g.state.disjoint = true
    frame(t, g, [9, 9, 9, 9])
    g.state.disjoint = false
    expect(t.read().frames).toBe(0)
    for (let i = 0; i < 3; i++) frame(t, g, [1, 1, 1, 1])
    const r = t.read()
    expect(r.frames).toBe(2)
    expect(r.total.filter((ms) => Math.abs(ms - 4) >= 1e-6)).toEqual([])
    expect(g.log.errors).toEqual([])
  })

  it('does not pile queries up when answers never come', () => {
    const g = fakeGl({ lag: 1e9 })
    const t = splitting(g)
    for (let i = 0; i < 200; i++) frame(t, g, [1, 1, 1, 1])
    expect(g.log.created).toBeLessThan(80)
    expect(t.read().frames).toBe(0)
    expect(t.waiting).toBe(true)
  })

  it('starts counting anew on restart, and keeps only the latest frames', () => {
    const g = fakeGl()
    const t = new PassTimer(g.gl, 4, 8)
    t.start()
    for (let i = 0; i < 5; i++) frame(t, g, [5, 5, 5, 5])
    t.restart()
    expect(t.read().frames).toBe(0)
    for (let i = 0; i < 30; i++) frame(t, g, [1, 1, 1, 1])
    const r = t.read()
    expect(r.frames).toBe(8)
    expect(Math.max(...r.total)).toBeCloseTo(4, 6)
  })
})
