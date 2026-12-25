/** An island of another size (the F2 panel, a mod's world): every map on its ground is of the new one, and nobody stops over it. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { orQuiet } from '../../src/engine/headless/quiet'
import { GroundCover } from '../../src/engine/render/GroundCover'
import { createSceneUniforms } from '../../src/engine/render/SceneUniforms'
import { go, HOME, wholeIsland } from '../helpers/wholeIsland'

let errors: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 12))
})
afterEach(() => {
  errors.mockRestore()
  vi.useRealTimers()
})

/** The whole island with the renderer's real ground cover, and the layers it was given. */
async function covered() {
  const g = await wholeIsland(5)
  const atlas = { table: {}, detail: { variants: [] } }
  const cover = new GroundCover(createSceneUniforms(), { world: g.world.island } as never, atlas as never, { peek: () => undefined } as never)
  const sizes = new Map<string, number>()
  const set = cover.setLayer.bind(cover)
  cover.setLayer = (id, layer) => {
    set(id, layer)
    if (layer) sizes.set(id, layer.map.sizeX)
    else sizes.delete(id)
  }
  Object.assign(g, { renderer: orQuiet({ cover }) })
  await g.sessions.start(null, { seed: 5, intro: false }) // again, now that there is a cover
  g.tick(60)
  expect([...sizes.keys()]).toEqual(expect.arrayContaining(['snow:cleared', 'drifts:leaves', 'trails:wear']))
  expect(new Set(sizes.values())).toEqual(new Set([128]))
  return { g, sizes }
}
const SMALL = 96

it.each([
  ['changed live', null],
  ['changed live from inside a room', HOME],
])(
  '%s',
  async (_how, room) => {
    const { g, sizes } = await covered()
    if (room) go(g, room)
    g.worldConfig.chunksX = g.worldConfig.chunksZ = SMALL / 16
    await g.world.regenerate()
    if (room) go(g, null)
    g.tick(120)
    expect(g.world.island.sizeX).toBe(SMALL)
    expect(sizes.size).toBeGreaterThan(2)
    expect(new Set(sizes.values())).toEqual(new Set([SMALL]))
    expect(g.scheduler.list().filter((s) => !s.enabled)).toEqual([])
    expect(errors).not.toHaveBeenCalled()
  },
  60_000,
)

it('started anew in another size', async () => {
  const { g, sizes } = await covered()
  g.config.setFileData('world', { ...g.worldConfig, chunksX: SMALL / 16, chunksZ: SMALL / 16 })
  await g.sessions.start(null, { seed: 5, intro: false })
  g.tick(120)
  expect(g.world.island.sizeX).toBe(SMALL)
  expect(new Set(sizes.values())).toEqual(new Set([SMALL]))
  expect(g.scheduler.list().filter((s) => !s.enabled)).toEqual([])
  expect(errors).not.toHaveBeenCalled()
}, 60_000)
