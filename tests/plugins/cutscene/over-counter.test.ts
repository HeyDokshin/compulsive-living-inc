/** Talks over counters and desks: the camera takes the side both faces are seen from, and looks over what stands there when they are on both. */
import { describe, expect, it } from 'vitest'
import { clearest, clearView, fromBehind, keepSide } from '../../../src/plugins/cutscene/clearView'
import { angleDiff, shotFor, type ShotInput } from '../../../src/plugins/cutscene/shot'
import { planShop, reaches } from '../../../src/plugins/shop/layout'
import type { PluginApi } from '../../../src/sdk'

const cfg = { zoom: 8.4, fit: 1.8, pitch: 12, focus: 0.72, aspect: 1.3, raise: 0.45, raiseLow: 0.24, steep: 0.45, clipMargin: 0.7 }
const lens = { half: 12, spread: Math.tan((11 * Math.PI) / 180) }
const ways = { sides: [0, 15, -15, 30, -30], aside: 0.8, steeper: 1.2 }
const RISES = [0, 8, 16, 24]
const FRONT = 75
const FLOOR = 8
const EYES = 1.05

type Spot = readonly [x: number, z: number]
/** Where a talk of these two is filmed from when the cells `counter` says so of hold something a block high. */
const filmed = (
  counter: (x: number, z: number) => boolean,
  hero: Spot,
  keeper: Spot,
  front?: number,
  tops?: (x: number, z: number) => number | undefined,
  seat = 0,
) => {
  const world = { surfaceY: () => FLOOR, blockerAt: () => undefined, isSolid: (x: number, y: number, z: number) => y === FLOOR && counter(x, z) }
  const api = { world, interiors: { current: 'test:room' }, entities: { query: () => [] } } as unknown as PluginApi
  const hiding = clearView(
    api,
    () => EYES,
    () => tops,
  )
  const [a, b] = [keeper, hero].map(([x, z]) => ({ x, y: FLOOR, z })) as [Record<'x' | 'y' | 'z', number>, Record<'x' | 'y' | 'z', number>]
  a.y += seat
  const input: ShotInput = { px: b.x, py: FLOOR, pz: b.z, nx: a.x, ny: FLOOR, nz: a.z, viewYaw: 45, flip: false, turn: 0, aspect: 1.7, low: false, lens, cfg }
  const hidden = (s: ReturnType<typeof shotFor>) => hiding(s, a, b) + (front === undefined ? 0 : fromBehind(s.yaw, front, FRONT))
  clearest(input, ways, RISES, shotFor, hidden)
  const shot = { ...shotFor(input) }
  /** How high over the middle of the picture a face is (shares of half of it). */
  const high = (p: { x: number; z: number }) => {
    const [yaw, pitch] = [(shot.yaw * Math.PI) / 180, (shot.pitch * Math.PI) / 180]
    const toward = (p.x - shot.x) * Math.sin(yaw) + (p.z - shot.z) * Math.cos(yaw)
    return ((FLOOR + EYES - shot.y) * Math.cos(pitch) - toward * Math.sin(pitch)) / (lens.half / shot.zoom)
  }
  return { ...input, shot, lowest: Math.min(high(a), high(b)), hidden: hidden(shot), square: hidden(shotFor({ ...input, rise: 0, turn: 0 })) }
}
const row =
  (...zs: number[]) =>
  (x: number, z: number) =>
    x >= 3 && x <= 8 && zs.includes(z)

describe('a talk in the aisle between counters', () => {
  it('is filmed from above them when they are on both sides, and the faces stand as high over the words', () => {
    const level = filmed(() => false, [4.8, 4.5], [6.2, 4.5])
    expect([level.rise, level.flip, level.turn]).toEqual([0, false, 0])
    for (const [hero, keeper] of [
      [4.8, 6.2],
      [6.2, 4.8],
    ] as const) {
      const between = filmed(row(3, 5, 6), [hero, 4.5], [keeper, 4.5])
      expect(between.rise).toBeGreaterThanOrEqual(16)
      expect(between.hidden).toBeLessThan(between.square / 5)
      expect(between.lowest).toBeGreaterThan(level.lowest - 0.03)
    }
  })

  it('is filmed over the one without goods all along it, when the room tells how high they stand', () => {
    const low = (till: number, island: number) => (_: number, z: number) => (z === 3 ? till : island)
    for (const x of [4.8, 5.5, 6.2])
      for (const by of [-1.4, 1.4]) {
        const over = (tops: (x: number, z: number) => number) =>
          Math.cos((filmed(row(3, 5, 6), [x, 4.5], [x + by, 4.5], undefined, tops).shot.yaw * Math.PI) / 180)
        expect(over(low(1.05, 1.55))).toBeLessThan(0)
        expect(over(low(1.55, 1.05))).toBeGreaterThan(0)
      }
  })

  it('the shop: over the till, wherever in the aisle the two stand', () => {
    const plan = planShop(0, 0)
    const counters = (x: number, z: number) => reaches(plan, x, z) !== undefined
    for (const [hero, keeper] of [
      [4.9, 6.3],
      [5.6, 7],
      [6.9, 5.5],
    ] as const) {
      const { shot } = filmed(counters, [hero, 4.5], [keeper, 4.5], undefined, (x, z) => reaches(plan, x, z))
      expect(Math.cos((shot.yaw * Math.PI) / 180)).toBeLessThan(0)
      expect(shot.pitch).toBeGreaterThanOrEqual(28)
    }
  })

  it('goes to the side where there is none before it climbs', () => {
    const open = filmed(row(5, 6), [4.8, 4.5], [6.2, 4.5])
    expect([open.rise, open.flip]).toEqual([0, true])
  })
})

describe('a talk over a desk', () => {
  /** The keeper sits behind it with their back to the wall. */
  const desk = (x: number, z: number) => z === 2 && x >= 7 && x <= 10
  it.each([
    ['across', [9, 3.3]],
    ['from the left', [8.1, 3.3]],
    ['from the right', [9.9, 3.3]],
    ['at the left end', [6.7, 3.3]],
    ['at the right end', [11.3, 3.3]],
  ] as const)('is filmed from before it, as low as any: the player stands %s', (_, hero) => {
    const { shot, rise } = filmed(desk, hero, [9, 1.3], 0)
    expect(Math.abs(angleDiff(shot.yaw, 0))).toBeLessThanOrEqual(FRONT)
    expect(rise).toBe(0)
  })

  it('whoever sits raised behind it is seen over it no worse than standing', () => {
    for (const x of [8.1, 9, 9.9]) {
      const [stands, sits] = [0, 0.3].map((seat) => filmed(desk, [x, 3.3], [9, 1.3], 0, undefined, seat))
      expect(sits!.rise).toBe(0)
      expect(sits!.hidden).toBeLessThan(stands!.hidden)
    }
  })

  it('the side taken is kept as the player steps up, when the usual view is square to neither', () => {
    const taken = filmed(desk, [10.65, 3.3], [9, 1.3], 0)
    for (const step of [-0.3, -0.1, 0.1, 0.3]) {
      const input: ShotInput = { ...taken, px: taken.px + step, pz: taken.pz - step }
      keepSide(Object.assign(input, { px: taken.px, pz: taken.pz }), shotFor)
      input.px += step
      input.pz -= step
      expect(Math.abs(angleDiff(shotFor(input).yaw, taken.shot.yaw))).toBeLessThan(20)
    }
  })
})
