/**
 * What keeps a slow frame from growing slower: ticks capped, the nearest ground meshed first, the picture made
 * smaller only when the GPU is what is late, and nothing left held when the window loses the player.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Input } from '../../../src/engine/input/Input'
import { GameLoop } from '../../../src/engine/loop/GameLoop'
import { Scheduler } from '../../../src/engine/loop/Scheduler'
import { pickNearestChunks } from '../../../src/engine/render/ChunkRenderer'
import { FrameGovernor, type GovernorSettings } from '../../../src/engine/render/frameGovernor'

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

type Pad = { index: number; connected: boolean; mapping: string; axes: number[]; buttons: Array<{ pressed: boolean }> }

describe('a gamepad when the window loses and gets back the player', () => {
  let input: Input
  afterEach(() => input.dispose())

  /** An input listening to a page with these pads plugged in; `jump` is on the first button. */
  function attached(pads: () => Pad[]) {
    const page = { addEventListener() {}, removeEventListener() {}, hidden: false }
    vi.stubGlobal('window', page)
    vi.stubGlobal('document', page)
    vi.stubGlobal('navigator', { getGamepads: pads })
    input = new Input()
    input.define('jump', ['Pad0'], 'test')
    input.attach(page as unknown as HTMLElement)
    return input
  }
  const held = (pressed = true, axes = [0, 0]): Pad => ({ index: 0, connected: true, mapping: 'standard', axes, buttons: [{ pressed }] })

  it('clears held gamepad buttons and stick on clearHeld()', () => {
    const input = attached(() => [held(true, [0.9, 0])])
    let presses = 0
    input.on('jump', () => presses++)
    input.pollGamepad()
    expect(input.isDown('jump')).toBe(true)
    expect(input.stick.x).toBeGreaterThan(0.5)
    expect(presses).toBe(1)

    input.clearHeld()
    expect(input.isDown('jump')).toBe(false)
    expect(input.stick.x).toBe(0)
    expect(input.stick.y).toBe(0)
  })

  it('a button still held when the player comes back is no new press, until it is let go and pressed again', () => {
    const pad = held()
    const input = attached(() => [pad])
    let presses = 0
    input.on('jump', () => presses++)
    input.pollGamepad()
    input.clearHeld()
    input.pollGamepad()
    expect(presses).toBe(1)
    pad.buttons[0]!.pressed = false
    input.pollGamepad()
    pad.buttons[0]!.pressed = true
    input.pollGamepad()
    expect(presses).toBe(2)
  })

  it('one listener failing does not keep the press from the next', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const input = attached(() => [held()])
    let presses = 0
    input.on('jump', () => {
      throw new Error('listener boom')
    })
    input.on('jump', () => presses++)
    input.pollGamepad()
    expect(presses).toBe(1)
    expect(error).toHaveBeenCalledTimes(1)
  })

  it('a pad pulled out is noticed at the next poll, once, and the keyboard is the device again', () => {
    let pads = [held()]
    const input = attached(() => pads)
    let lost = 0
    input.onPadLost = () => lost++
    input.pollGamepad()
    expect(input.device.value).toBe('gamepad')
    pads = []
    input.pollGamepad()
    input.pollGamepad()
    expect(lost).toBe(1)
    expect(input.device.value).toBe('keyboard')
  })
})
