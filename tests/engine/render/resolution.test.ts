/** The picture's resolution follows the screen the window is on, not only the window's size. */
import { afterEach, expect, it, vi } from 'vitest'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { Resolution } from '../../../src/engine/render/framePipeline'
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
  resolution.update()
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
