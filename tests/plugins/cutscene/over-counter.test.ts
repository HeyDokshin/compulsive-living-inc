/** A talk in the aisle between a till and an island of goods: whichever side it is filmed from, the camera looks over what stands there. */
import { describe, expect, it } from 'vitest'
import { clearest, clearView } from '../../../src/plugins/cutscene/clearView'
import { shotFor, type ShotInput } from '../../../src/plugins/cutscene/shot'
import type { PluginApi } from '../../../src/sdk'

const cfg = { zoom: 8.4, fit: 1.8, pitch: 12, focus: 0.72, aspect: 1.3, raise: 0.45, raiseLow: 0.24, steep: 0.45, clipMargin: 0.7 }
const lens = { half: 12, spread: Math.tan((11 * Math.PI) / 180) }
const ways = { sides: [0, 15, -15, 30, -30], aside: 0.8, steeper: 4 }
const RISES = [0, 8, 16, 24]
const FLOOR = 8
/** The two stand along x, in the middle of a row of cells. */
const hero = { x: 4.8, y: FLOOR, z: 4.5 }
const keeper = { x: 6.2, y: FLOOR, z: 4.5 }

/** Where it is filmed from when the rows of cells `counters` (z) hold something a block high. */
const filmed = (counters: readonly number[]) => {
  const world = { surfaceY: () => FLOOR, blockerAt: () => undefined, isSolid: (_x: number, y: number, z: number) => y === FLOOR && counters.includes(z) }
  const api = { world, interiors: { current: 'test:room' }, entities: { query: () => [] } } as unknown as PluginApi
  const hiding = clearView(api, () => 1.05)
  const hidden = (s: ReturnType<typeof shotFor>) => hiding(s, keeper, hero)
  const input: ShotInput = {
    px: hero.x,
    py: FLOOR,
    pz: hero.z,
    nx: keeper.x,
    ny: FLOOR,
    nz: keeper.z,
    viewYaw: 45,
    flip: false,
    turn: 0,
    aspect: 1.7,
    low: false,
    lens,
    cfg,
  }
  clearest(input, ways, RISES, shotFor, hidden)
  return { ...input, hidden: hidden(shotFor(input)) }
}

describe('a talk between counters', () => {
  it('is filmed from above them when they are on both sides', () => {
    const level = filmed([])
    expect([level.above, level.flip, level.turn]).toEqual([0, false, 0])
    const between = filmed([3, 5, 6])
    expect(between.above).toBeGreaterThanOrEqual(16)
  })

  it('goes to the side where there is none before it climbs', () => {
    expect(filmed([5, 6]).above).toBe(0)
    expect(filmed([5, 6]).flip).toBe(true)
  })
})
