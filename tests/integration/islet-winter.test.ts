/** An islet in winter: what stands on its land stands on the snow, and the island's shovel has nothing to do there. */
import { Group } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import { orQuiet } from '../../src/engine/headless/quiet'
import { action, clock, goInto, headlessIsland, topOf } from '../helpers/headlessIsland'

// (whole islands are made here)
vi.setConfig({ testTimeout: 60_000 })

const ISLET = 'expeditions:caves'

/** The game with a picture of its own making: models are empty groups, and the snow lies as deep as `snow` says. */
async function withSnow() {
  const g = await headlessIsland()
  const snow = { depth: 0.3, version: 1 }
  const made: Array<{ id: string; o: Group }> = []
  Object.assign(g, {
    renderer: orQuiet({
      groundLift: () => snow.depth,
      snowDepthAt: () => snow.depth,
      cover: orQuiet({
        get snowVersion() {
          return snow.version
        },
      }),
    }),
    modelLibrary: orQuiet({
      createVoxel: (id: string) => {
        const o = new Group()
        made.push({ id, o })
        return o
      },
    }),
  })
  return { g, snow, made }
}

/** One frame of the islet's own drawing (the other plugins draw nothing here). */
const frame = (g: HeadlessGame) => {
  for (const s of g.scheduler.list()) if (s.phase === 'render') g.scheduler.setEnabled(s.id, s.id === 'expeditions:islet')
  g.scheduler.run('render', { dt: 1 / 60 } as never)
}

describe('an islet in winter', () => {
  beforeEach(() => clock(2026, 0, 20))
  afterEach(() => void vi.useRealTimers())

  it('notes, puzzles and the goal stand on the snow, as deep as it lies now; the boat stays on the water', async () => {
    const { g, snow, made } = await withSnow()
    goInto(g, ISLET)
    const ground = g.world.ground
    const boat = made.find((m) => m.id === 'onboarding:boat')!
    const things = made.filter((m) => m !== boat && m.o.parent === boat.o.parent)
    expect(things.some((m) => m.id === 'expeditions:note')).toBe(true)
    // (the land has steps of whole blocks: what is over them is the snow)
    const over = () => things.map((m) => +(m.o.position.y - Math.floor(m.o.position.y)).toFixed(3))
    expect(new Set(over())).toEqual(new Set([0.3]))
    expect(boat.o.position.y).toBeCloseTo(ground - 0.35)

    snow.depth = 0.1
    snow.version++
    frame(g)
    expect(new Set(over())).toEqual(new Set([0.1]))
    expect(boat.o.position.y).toBeCloseTo(ground - 0.35)
  })

  it('the shovel is not offered to clear snow there: the map of what is cleared is the island’s', async () => {
    const { g } = await withSnow()
    const clear = action(g, 'snow:clear')
    expect(clear.when!(topOf(g, 60, 60))).toBe(true)
    goInto(g, ISLET)
    const a = g.interiors.area(ISLET)
    expect(clear.when!(topOf(g, a.x + 20, a.z + 20))).toBe(false)
  })
})
