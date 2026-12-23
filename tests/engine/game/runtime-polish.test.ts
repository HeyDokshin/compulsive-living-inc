import { describe, expect, it, vi } from 'vitest'
import { locale, registerStrings, setLocale, t } from '../../../src/engine/i18n/i18n'
import { Input } from '../../../src/engine/input/Input'
import { GameLoop } from '../../../src/engine/loop/GameLoop'
import { Scheduler } from '../../../src/engine/loop/Scheduler'
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'
import { ChunkRenderer, pickNearestChunks, waitForTerrain } from '../../../src/engine/render/ChunkRenderer'
import { MesherStalled } from '../../../src/engine/world/mesher/MesherPool'
import { FrameGovernor, type GovernorSettings } from '../../../src/engine/render/frameGovernor'
import { clampPhotoShot, PHOTO_FILTERS } from '../../../src/plugins/hud/photo'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

const uniforms = createSceneUniforms()

const GOV: GovernorSettings = {
  targetFps: 60,
  minScale: 0.5,
  step: 0.1,
  interval: 0.5,
  headroom: 0.15,
  calmToRaise: 2,
  cooldown: 5,
  slowToDrop: 2,
  hitch: 0.25,
}

describe('GameLoop catch-up cap', () => {
  it('caps fixed simulation ticks on long frames and drops excess backlog', () => {
    const scheduler = new Scheduler()
    let ticks = 0
    let renders = 0
    scheduler.add({ id: 'test:update', phase: 'update', run: () => ticks++ }, 'test')
    scheduler.add({ id: 'test:render', phase: 'render', run: () => renders++ }, 'test')

    const loop = new GameLoop(scheduler, { tickRate: 120, maxFrameTime: 0.25, maxTicksPerFrame: 4 })
    // 0.25s at 120Hz would be 30 ticks without a cap
    const ran = loop.advance(0.25)
    expect(ran).toBe(4)
    expect(ticks).toBe(4)
    expect(renders).toBe(1)

    // Next normal 60Hz frame should run 2 ticks (120/60), not leftover backlog from the spike
    const ran2 = loop.advance(1 / 60)
    expect(ran2).toBe(2)
    expect(ticks).toBe(6)
    expect(renders).toBe(2)
  })
})

describe('pickNearestChunks incremental scheduler', () => {
  it('picks top-k nearest dirty chunks excluding in-flight and out-of-range', () => {
    const dirty = new Set([0, 1, 2, 3, 4, 5, 99])
    const inFlight = new Set([2])
    const distances = [50, 10, 1, 30, 5, 20]
    const outIdx: number[] = []
    const outScore: number[] = []

    const n = pickNearestChunks(dirty, inFlight, 3, 6, (ci) => distances[ci] ?? Infinity, outIdx, outScore)
    expect(n).toBe(3)
    expect(outIdx.slice(0, n)).toEqual([4, 1, 5])
    expect(outScore.slice(0, n)).toEqual([5, 10, 20])
  })

  it('handles limit larger than available candidates', () => {
    const dirty = new Set([1, 0])
    const outIdx: number[] = []
    const n = pickNearestChunks(dirty, new Set(), 5, 2, (ci) => (ci === 0 ? 10 : 2), outIdx)
    expect(n).toBe(2)
    expect(outIdx.slice(0, n)).toEqual([1, 0])
  })
})

describe('FrameGovernor CPU vs GPU separation', () => {
  it('does not lower render scale when hardware GPU time is within budget (CPU-bound)', () => {
    const g = new FrameGovernor()
    let verdict: string = 'none'
    // Frame takes 28ms total (over 16.7ms budget), but GPU only takes 6ms -> CPU-bound
    for (let i = 0; i < 25; i++) verdict = g.update(0.028, GOV, { cpuTime: 0.025, gpuTime: 0.006 })
    expect(verdict).toBe('none')
    expect(g.scale).toBe(1)
  })

  it('leaves the scale alone while frames come on time, whatever the GPU timer reads (a GPU saving power)', () => {
    const g = new FrameGovernor()
    let verdict: string = 'none'
    for (let i = 0; i < 400 && verdict === 'none'; i++) verdict = g.update(1 / 60, GOV, { cpuTime: 0.004, gpuTime: 0.024 })
    expect(verdict).toBe('none')
    expect(g.scale).toBe(1)
  })

  it('lowers render scale when hardware GPU time exceeds budget', () => {
    const g = new FrameGovernor()
    let scaled = false
    for (let i = 0; i < 25; i++) {
      if (g.update(0.028, GOV, { cpuTime: 0.004, gpuTime: 0.024 }) === 'scale') scaled = true
    }
    expect(scaled).toBe(true)
    expect(g.scale).toBeLessThan(1)
  })

  it('does not lower render scale when the GPU is over budget but the frame is late for something else', () => {
    const g = new FrameGovernor()
    // a busy page holds every frame for 40 ms; a GPU with time to spare runs slowly and reads 20 ms
    const said = new Set<string>()
    for (let i = 0; i < 100; i++) said.add(g.update(0.04, GOV, { cpuTime: 0.004, gpuTime: 0.02 }))
    expect([...said]).toEqual(['none'])
  })

  it('does not lower render scale on CPU-bound frames when GPU timer queries are unavailable', () => {
    const g = new FrameGovernor()
    let verdict: string = 'none'
    // 28ms frame where synchronous CPU work alone is 26ms (>= 85% of frame)
    for (let i = 0; i < 25; i++) verdict = g.update(0.028, GOV, { cpuTime: 0.026 })
    expect(verdict).toBe('none')
    expect(g.scale).toBe(1)
  })
})

describe('Input gamepad focus recovery', () => {
  it('clears held gamepad buttons and stick on clearHeld()', () => {
    const input = new Input()
    input.define('jump', ['Pad0'], 'test')
    // Simulate a connected gamepad with Pad0 held and stick pushed right
    const orig = navigator.getGamepads
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => [{ connected: true, axes: [0.9, 0], buttons: [{ pressed: true }] }],
    })
    try {
      // Attach a press handler by calling attach on a dummy element or simulating via pollGamepad
      let pressedCount = 0
      input.on('jump', () => pressedCount++)
      // Minimal DOM event target stub for attach()
      const stub = {
        addEventListener() {},
        removeEventListener() {},
      } as unknown as HTMLElement
      const origWin = globalThis.window
      const origDoc = globalThis.document
      if (!origWin) {
        ;(globalThis as Record<string, unknown>).window = { addEventListener() {}, removeEventListener() {} }
      }
      if (!origDoc) {
        ;(globalThis as Record<string, unknown>).document = { addEventListener() {}, removeEventListener() {}, hidden: false }
      }
      try {
        input.attach(stub)
        input.pollGamepad()
        expect(input.isDown('jump')).toBe(true)
        expect(input.stick.x).toBeGreaterThan(0.5)
        expect(pressedCount).toBe(1)

        // Focus lost / blur clears held gamepad state
        input.clearHeld()
        expect(input.isDown('jump')).toBe(false)
        expect(input.stick.x).toBe(0)
        expect(input.stick.y).toBe(0)
      } finally {
        input.dispose()
        if (!origWin) delete (globalThis as Record<string, unknown>).window
        if (!origDoc) delete (globalThis as Record<string, unknown>).document
      }
    } finally {
      Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: orig })
    }
  })
})

describe('i18n localization (Stage 17)', () => {
  it('switches between RU and EN, interpolates variables, and falls back safely', () => {
    setLocale('ru')
    expect(locale.value).toBe('ru')
    expect(t('menu.settings')).toBe('Настройки')
    setLocale('en')
    expect(t('menu.settings')).toBe('Settings')
    expect(t('settings.quality.now', { label: 'High' })).toBe('now: High')
    registerStrings('en', { 'test.hello': 'Hello, {name}!' })
    expect(t('test.hello', { name: 'Island' })).toBe('Hello, Island!')
    expect(t('missing.key')).toBe('missing.key')
    setLocale('ru')
  })
})

describe('Photo Mode helpers (Stage 19)', () => {
  it('clamps pitch and zoom within safe framing bounds and defines filters', () => {
    expect(clampPhotoShot(2, 0.5)).toEqual({ pitch: 10, zoom: 1.8 })
    expect(clampPhotoShot(85, 20)).toEqual({ pitch: 62, zoom: 9.0 })
    expect(PHOTO_FILTERS.length).toBeGreaterThanOrEqual(5)
  })
})

describe('GameLoop & Scheduler hardening (Phase 3)', () => {
  it('clamps negative dt and reuses TickContext without per-frame allocation', () => {
    const scheduler = new Scheduler()
    const seen: object[] = []
    scheduler.add({ id: 'test:r', phase: 'render', run: (ctx) => void seen.push(ctx) }, 'test')
    const loop = new GameLoop(scheduler, { tickRate: 60 })
    expect(loop.advance(-0.5)).toBe(0)
    expect(loop.tick).toBe(0)
    loop.advance(0.02)
    expect(seen).toHaveLength(2)
    expect(seen[0]).toBe(seen[1])
  })

  it('buckets Scheduler systems safely when a system adds or removes entries during a phase', () => {
    const scheduler = new Scheduler()
    const order: string[] = []
    let offA = () => {}
    offA = scheduler.add(
      {
        id: 'test:a',
        phase: 'update',
        priority: 0,
        run: () => {
          order.push('a')
          offA()
          scheduler.add({ id: 'test:c', phase: 'update', priority: 2, run: () => void order.push('c') }, 'test')
        },
      },
      'test',
    )
    scheduler.add({ id: 'test:b', phase: 'update', priority: 1, run: () => void order.push('b') }, 'test')
    scheduler.run('update', { dt: 0.016, tick: 0, alpha: 1, time: 0 })
    expect(order).toEqual(['a', 'b'])
    scheduler.run('update', { dt: 0.016, tick: 1, alpha: 1, time: 0.016 })
    expect(order).toEqual(['a', 'b', 'b', 'c'])
  })

  it('suppresses held pad presses across blur until released and detects disconnect before event', () => {
    const input = new Input()
    input.define('jump', ['Pad0'], 'test')
    let pads: Array<{ index: number; connected: boolean; mapping: string; axes: number[]; buttons: Array<{ pressed: boolean }> }> = [
      { index: 0, connected: true, mapping: 'standard', axes: [0, 0], buttons: [{ pressed: true }] },
    ]
    const orig = navigator.getGamepads
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => pads })
    let presses = 0
    let lostCount = 0
    input.on('jump', () => {
      throw new Error('listener boom')
    })
    input.on('jump', () => presses++)
    input.onPadLost = () => lostCount++
    const stub = { addEventListener() {}, removeEventListener() {} } as unknown as HTMLElement
    const origWin = globalThis.window
    const origDoc = globalThis.document
    if (!origWin) (globalThis as Record<string, unknown>).window = { addEventListener() {}, removeEventListener() {} }
    if (!origDoc) (globalThis as Record<string, unknown>).document = { addEventListener() {}, removeEventListener() {}, hidden: false }
    const errSpy = globalThis.console.error
    globalThis.console.error = () => {}
    try {
      input.attach(stub)
      input.pollGamepad()
      expect(presses).toBe(1)
      input.clearHeld()
      // Still holding Pad0 right after blur refocus: must NOT re-trigger fresh press
      input.pollGamepad()
      expect(presses).toBe(1)
      // Release then press again: works normally
      pads[0]!.buttons[0]!.pressed = false
      input.pollGamepad()
      pads[0]!.buttons[0]!.pressed = true
      input.pollGamepad()
      expect(presses).toBe(2)
      // Unplug detected in pollGamepad() before gamepaddisconnected fires onPadLost once
      pads = []
      input.pollGamepad()
      expect(lostCount).toBe(1)
      expect(input.device.value).toBe('keyboard')
    } finally {
      globalThis.console.error = errSpy
      input.dispose()
      if (!origWin) delete (globalThis as Record<string, unknown>).window
      if (!origDoc) delete (globalThis as Record<string, unknown>).document
      Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: orig })
    }
  })
})

it('rejects old terrain jobs after a same-size island switch and keeps the ground during edits', async () => {
  const world = new VoxelWorld()
  world.reset(2, 1, 8)
  const finish: Array<() => void> = []
  const empty = { index: new Uint16Array() }
  const pool = {
    capacity: 2,
    stats: () => ({ workers: 2 }),
    mesh: () => new Promise((resolve) => finish.push(() => resolve({ opaque: empty, transparent: empty }))),
  }
  const chunks = new ChunkRenderer(uniforms, world, { texture: null } as never, pool as never)
  chunks.update()
  world.reset(2, 1, 8)
  chunks.reset()
  chunks.update()
  expect(finish).toHaveLength(4)
  finish[0]!()
  finish[1]!()
  finish[2]!()
  await Promise.resolve()
  expect(chunks.terrainReady).toBe(false)
  finish[3]!()
  await Promise.resolve()
  expect(chunks.terrainReady).toBe(true)
  chunks.remeshAll()
  expect(chunks.pending).toBe(2)
  expect(chunks.terrainReady).toBe(true)
  chunks.dispose()
})

it('waits only for the visible terrain and bounds failures until an explicit retry', async () => {
  const world = new VoxelWorld()
  world.reset(2, 1, 8)
  const empty = { index: new Uint16Array() }
  let calls = 0
  const pool = {
    capacity: 1,
    stats: () => ({ workers: 1 }),
    mesh: async () => {
      calls++
      if (calls > 1 && calls <= 4) throw Error('failed job')
      return { opaque: empty, transparent: empty }
    },
  }
  const chunks = new ChunkRenderer(uniforms, world, { texture: null } as never, pool as never)
  chunks.inView = (x) => x < 16
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    chunks.update(8, 8)
    for (let i = 0; i < 8; i++) {
      await new Promise((r) => setTimeout(r, 0))
      chunks.update()
    }
    expect(calls).toBe(4)
    expect(chunks.terrainReady).toBe(true)
    chunks.inView = () => true
    expect(chunks.terrainReady).toBe(false)
    chunks.retryFailed()
    chunks.update()
    await Promise.resolve()
    expect(chunks.terrainReady).toBe(true)
  } finally {
    error.mockRestore()
    chunks.dispose()
  }
})

it('meshes again after a slow worker is replaced, without counting it against the chunk', async () => {
  const world = new VoxelWorld()
  world.reset(1, 1, 8)
  const empty = { index: new Uint16Array() }
  let calls = 0
  const pool = {
    capacity: 1,
    stats: () => ({ workers: 1 }),
    mesh: async () => {
      calls++
      if (calls <= 3) throw new MesherStalled()
      return { opaque: empty, transparent: empty }
    },
  }
  const chunks = new ChunkRenderer(uniforms, world, { texture: null } as never, pool as never)
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    for (let i = 0; i < 6; i++) {
      chunks.update(8, 8)
      await new Promise((r) => setTimeout(r, 0))
    }
    expect(calls).toBe(4)
    expect(chunks.terrainReady).toBe(true)
    expect(error).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalled()
  } finally {
    error.mockRestore()
    warn.mockRestore()
    chunks.dispose()
  }
})

it('holds the veil through slow progress, recovers one stall and requires two complete frames', async () => {
  let frames = 0
  const chunks = { meshedCount: 0, pending: 1, terrainReady: false, retryFailed: vi.fn(), recoverStalled: vi.fn() }
  vi.stubGlobal('document', { hidden: false })
  vi.stubGlobal('requestAnimationFrame', (next: FrameRequestCallback) => {
    frames++
    if (frames <= 6) chunks.meshedCount++
    if (frames === 11) chunks.terrainReady = true
    next(frames * 2000)
  })
  try {
    expect(await waitForTerrain(chunks, 1, () => frames !== 12)).toBe(true)
    expect(chunks.recoverStalled).toHaveBeenCalledTimes(1)
    expect(frames).toBe(14)
    chunks.terrainReady = false
    expect(await waitForTerrain(chunks, 1)).toBe(false)
    expect(chunks.recoverStalled).toHaveBeenCalledTimes(2)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('gives queued worker messages a chance after one long render frame', async () => {
  const chunks = { meshedCount: 0, pending: 3, terrainReady: false, retryFailed: vi.fn(), recoverStalled: vi.fn() }
  const times = [0, 16, 32, 48, 31048, 31064, 31080, 31096]
  let frame = 0
  vi.stubGlobal('document', { hidden: false })
  vi.stubGlobal('requestAnimationFrame', (next: FrameRequestCallback) => {
    if (frame === 5) chunks.meshedCount++
    if (frame >= 6) chunks.terrainReady = true
    next(times[frame++]!)
  })
  try {
    expect(await waitForTerrain(chunks, 25)).toBe(true)
    expect(chunks.recoverStalled).not.toHaveBeenCalled()
  } finally {
    vi.unstubAllGlobals()
  }
})
