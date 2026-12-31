/** The picture's resolution follows the screen the window is on, not only the window's size. */
import { afterEach, expect, it, vi } from 'vitest'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { Resolution } from '../../../src/engine/render/framePipeline'
import { GpuStats } from '../../../src/engine/render/gpuStats'
import { Renderer } from '../../../src/engine/render/Renderer'

afterEach(() => vi.unstubAllGlobals())

it('the window dragged to a screen of another density, its size the same: drawn at the new density from the next frame', () => {
  const cfg = EngineConfigSchema.parse({})
  const screen = { devicePixelRatio: 1 }
  vi.stubGlobal('window', screen)
  const set: number[] = []
  const resolution = new Resolution(
    { setPixelRatio: (r: number) => set.push(r) } as never,
    { clientWidth: 800, clientHeight: 500 } as HTMLElement,
    cfg,
    { scale: 1, update: () => 'none' } as never,
    { supported: false, watch: () => () => {} } as never,
  )
  // the renderer's own step before a frame, with nothing else of it
  const renderer = Object.assign(Object.create(Renderer.prototype) as object, {
    resolution,
    pipeline: 'hdr',
    lastCpuTime: 0,
    needsResize: false,
  }) as unknown as {
    govern(): void
    needsResize: boolean
  }
  const frames = () => {
    renderer.needsResize = false
    renderer.govern()
    const first = renderer.needsResize
    for (let i = 0; i < 4; i++) renderer.govern()
    return first
  }
  resolution.update('hdr')
  expect(frames()).toBe(false)
  expect(set).toEqual([1])
  screen.devicePixelRatio = 2
  expect(frames()).toBe(true)
  expect(set).toEqual([1, 2])
  // over the cap: the ratio stays, and the frames after do no work for it
  screen.devicePixelRatio = 3
  expect(frames()).toBe(false)
  screen.devicePixelRatio = 1
  expect(frames()).toBe(true)
  expect(set).toEqual([1, 2, 1])
})

/** The picture of a 1440 × 900 window on a 2× screen, with nothing of the renderer but its sizes. */
function sized(engine: object, pipeline: 'hdr' | 'classic' = 'hdr') {
  vi.stubGlobal('window', { devicePixelRatio: 2 })
  const cfg = EngineConfigSchema.parse(engine)
  const canvas = { ratio: 0 }
  const renderer = { setPixelRatio: (r: number) => (canvas.ratio = r), setSize: () => {} }
  const told: Array<{ stretched: boolean }> = []
  const hdr = { setSize: (_drawn: object, stretched: boolean) => told.push({ stretched }) }
  const governor = { scale: 1 }
  const resolution = new Resolution(renderer as never, { clientWidth: 1440, clientHeight: 900 } as HTMLElement, cfg, governor as never, {} as never)
  const resize = () => resolution.resize({ pipeline, hdr, postfx: null } as never, cfg.style)
  resize()
  return { resolution, canvas, told, governor, resize, cfg }
}

it('fewer pixels: the scene is drawn with few, the canvas under it stays dense', () => {
  const { resolution, canvas, told } = sized({ render: { maxPixels: 2.5, fewer: true, fewerPixels: 1 } })
  const { width, height, ratio } = resolution.drawn
  expect((width * height) / 1e6).toBeCloseTo(1, 1)
  expect(width).toBe(Math.floor(1440 * ratio))
  expect((canvas.ratio ** 2 * 1440 * 900) / 1e6).toBeCloseTo(4, 1)
  expect(told).toEqual([{ stretched: true }])
})

it('a new picture chain is sized though nothing else has changed since the last one', () => {
  const { resolution, cfg } = sized({ render: { fewer: true } })
  const another = { setSize: vi.fn() }
  expect(resolution.resize({ pipeline: 'hdr', hdr: another, postfx: null } as never, cfg.style)).toBe(true)
  expect(another.setSize).toHaveBeenCalledOnce()
})

it('all the pixels it may have, or a plain pipeline: the canvas is as big as the picture, as it always was', () => {
  for (const [engine, pipeline] of [[{ render: { maxPixels: 2.5 } }, 'hdr'] as const, [{ render: { fewer: true } }, 'classic'] as const]) {
    const { resolution, canvas } = sized(engine, pipeline)
    expect(canvas.ratio).toBe(resolution.drawn.ratio)
  }
})

it('dynamic resolution changes what is drawn, not the canvas', () => {
  const { resolution, canvas, governor, resize } = sized({ render: { maxPixels: 2.5 }, fx: { dynamic: { enabled: true } } })
  const [drawn, dense] = [resolution.drawn.ratio, canvas.ratio]
  governor.scale = 0.8
  expect(resize()).toBe(true)
  expect(resolution.drawn.ratio).toBeCloseTo(drawn * 0.8, 6)
  expect(canvas.ratio).toBe(dense)
  expect(resize()).toBe(false)
})

it("a frame is weighed once: waited for before it and after, and the GPU's part told", () => {
  const stats = new GpuStats({ getExtension: () => null } as never)
  const order: string[] = []
  const now = vi.spyOn(performance, 'now')
  let clock = 0
  now.mockImplementation(() => clock)
  stats.weigh(
    () => {
      order.push('wait')
      clock += 20
    },
    (ms) => order.push(`${ms} ms`),
  )
  stats.begin()
  order.push('draw')
  stats.end()
  stats.begin()
  stats.end()
  now.mockRestore()
  expect(order).toEqual(['wait', 'draw', 'wait', '20 ms'])
})
