/** Talks over counters and desks: the camera takes the side both faces are seen from, and looks over what stands there when they are on both. */
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import { clearest, clearView, fromBehind, keepSide, keepWhole, turnedAway } from '../../../src/plugins/cutscene/clearView'
import { angleDiff, cheatTo, shotFor, type Shot, type ShotInput } from '../../../src/plugins/cutscene/shot'
import { COUNTER_TOP, goodSpot, heightsOf, ON_TILL, planShop, post, reaches, SHOP_W, TILL_TOP } from '../../../src/plugins/shop/layout'
import type { PluginApi } from '../../../src/sdk'
import { repoText } from '../../helpers/content'

const cfg = { zoom: 8.4, fit: 1.8, pitch: 12, focus: 0.72, aspect: 1.3, raise: 0.45, raiseLow: 0.24, steep: 0.45, clipMargin: 0.7 }
const lens = { half: 12, spread: Math.tan((11 * Math.PI) / 180) }
const ways = { sides: [0, 15, -15, 30, -30], aside: 0.5, steeper: 0.7 }
const RISES = [0, 8, 16, 20, 24, 28, 32]
const TURNED = 2
const FRONT = 75
const FLOOR = 8
const EYES = 0.96
const looks = { facing: 24, cheat: 82, eyeHeight: EYES }

type Spot = readonly [x: number, z: number]
/** Where a talk of these two is filmed from when the cells `counter` says so of hold something a block high. */
const filmed = (
  counter: (x: number, z: number) => boolean,
  hero: Spot,
  keeper: Spot,
  front?: number,
  tops?: (x: number, z: number) => number | undefined,
  seat = 0,
  aspect = 1.7,
) => {
  const world = { surfaceY: () => FLOOR, blockerAt: () => undefined, isSolid: (x: number, y: number, z: number) => y === FLOOR && counter(x, z) }
  const api = { world, interiors: { current: 'test:room' }, entities: { query: () => [] } } as unknown as PluginApi
  const hiding = clearView(api, looks, lens, () => tops)
  const [a, b] = [keeper, hero].map(([x, z]) => ({ x, y: FLOOR, z })) as [Record<'x' | 'y' | 'z', number>, Record<'x' | 'y' | 'z', number>]
  a.y += seat
  const input: ShotInput = { px: b.x, py: FLOOR, pz: b.z, nx: a.x, ny: FLOOR, nz: a.z, viewYaw: 45, flip: false, turn: 0, aspect, low: false, lens, cfg }
  const film = (i: ShotInput): Shot => {
    const s = shotFor(i)
    if (tops) keepWhole(s, lens, i.aspect, FLOOR, tops)
    return s
  }
  const hidden = (s: Shot) =>
    hiding(s, a, b) + turnedAway(s.yaw, a, b, looks.facing, looks.cheat) * TURNED + (front === undefined ? 0 : fromBehind(s.yaw, front, FRONT))
  clearest(input, ways, RISES, film, hidden)
  const shot = { ...film(input) }
  /** How high over the middle of the picture a face is (shares of half of it). */
  const high = (p: { x: number; z: number }) => {
    const [yaw, pitch] = [(shot.yaw * Math.PI) / 180, (shot.pitch * Math.PI) / 180]
    const toward = (p.x - shot.x) * Math.sin(yaw) + (p.z - shot.z) * Math.cos(yaw)
    return ((FLOOR + EYES - shot.y) * Math.cos(pitch) - toward * Math.sin(pitch)) / (lens.half / shot.zoom)
  }
  return { ...input, shot, lowest: Math.min(high(a), high(b)), hidden: hidden(shot), square: hidden(film({ ...input, rise: 0, turn: 0 })) }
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
      expect(between.rise).toBeGreaterThan(0)
      expect(between.hidden).toBeLessThan(between.square / 3)
      expect(between.lowest).toBeGreaterThan(level.lowest - 0.03)
    }
  })

  it('is filmed over the one without goods all along it, when the room tells how high they stand', () => {
    const counters = row(3, 5, 6)
    const low = (till: number, island: number) => (x: number, z: number) => (counters(Math.floor(x), Math.floor(z)) ? (z < 4 ? till : island) : undefined)
    for (const x of [4.8, 5.5, 6.2])
      for (const by of [-1.4, 1.4]) {
        const over = (tops: ReturnType<typeof low>) => Math.cos((filmed(counters, [x, 4.5], [x + by, 4.5], undefined, tops).shot.yaw * Math.PI) / 180)
        expect(over(low(1.05, 1.55))).toBeLessThan(0)
        expect(over(low(1.55, 1.05))).toBeGreaterThan(0)
      }
  })

  it('goes to the side where there is none before it climbs', () => {
    const open = filmed(row(5, 6), [4.8, 4.5], [6.2, 4.5])
    expect([open.rise, open.flip]).toEqual([0, true])
  })
})

type Box = readonly [x0: number, z0: number, x1: number, z1: number, y: number]
const DEG = 180 / Math.PI
/** What of a face is seen past these things: one eye, the other, the mouth; and how far round from the front (degrees). */
const faceOf = (s: Shot, [x, z]: Spot, [tx, tz]: Spot, things: readonly Box[]) => {
  const [yaw, pitch] = [s.yaw / DEG, s.pitch / DEG]
  const to = Math.atan2(tx - x, tz - z)
  const body = cheatTo(to, yaw, looks.facing / DEG, looks.cheat / DEG)
  // (the head goes back to the other one by 15°)
  const head = body + Math.max(-15, Math.min(15, angleDiff(to * DEG, body * DEG))) / DEG
  const off = lens.half / s.zoom / lens.spread
  const from = [s.x + Math.sin(yaw) * Math.cos(pitch) * off, s.y + Math.sin(pitch) * off, s.z + Math.cos(yaw) * Math.cos(pitch) * off] as const
  const seen = [
    // (the lowest of the heroes and the keepers)
    [-0.12, 0.95, 0.25],
    [0.12, 0.95, 0.25],
    [0, 0.86, 0.28],
  ].map(([side, y, ahead]) => {
    const at = [x + Math.cos(head) * side! + Math.sin(head) * ahead!, FLOOR + y!, z - Math.sin(head) * side! + Math.cos(head) * ahead!] as const
    for (let k = 0; k < 1; k += 0.002) {
      const [px, py, pz] = [0, 1, 2].map((i) => at[i]! + (from[i]! - at[i]!) * k) as [number, number, number]
      if (things.some(([x0, z0, x1, z1, top]) => px > x0 && px < x1 && pz > z0 && pz < z1 && py < FLOOR + top)) return false
    }
    return true
  })
  return { seen: seen.filter(Boolean).length, round: Math.abs(angleDiff(head * DEG, s.yaw)) }
}

describe('a talk before the till of the shop', () => {
  const plan = planShop(0, 0)
  const middling = heightsOf(plan)
  const tops = (x: number, z: number) => reaches(plan, middling, x, z)
  const till: Box[] = [[4, 3, 8, 4, TILL_TOP], ...ON_TILL]
  const places = Array.from({ length: 15 }, (_, i) => 4.3 + i * 0.25)
  const shots = places.map((x) => {
    const stand = { x: 0, z: 0 }
    post(plan, { x, z: 4.5 }, stand)
    // (the player has stepped up to the till)
    const [hero, tosha] = [[x, 4.45] as const, [stand.x, stand.z] as const]
    const { shot } = filmed((u, v) => tops(u + 0.5, v + 0.5) !== undefined, hero, tosha, undefined, tops)
    return { at: `the player at ${x}`, shot, faces: [faceOf(shot, hero, tosha, till), faceOf(shot, tosha, hero, till)] }
  })

  it('shows all of both faces, neither from behind, wherever along it they stand', () => {
    for (const { at, shot, faces } of shots) {
      expect(shot.pitch, at).toBeLessThanOrEqual(28)
      for (const { seen, round } of faces) {
        expect(round, at).toBeLessThan(60)
        expect(seen, at).toBe(3)
      }
    }
  })

  it('goes to the side where no tall good hides a face', () => {
    // a crate and a lantern on the west counter by the till's end, and nothing tall on the east one; then the other way round
    const tall = { '2': { high: 0.72, x: 0.45, z: 0.45 }, '3': { high: 0.93, x: 0.2, z: 0.2 }, '4': { high: 0.55, x: 0.3, z: 0.3 } }
    for (const side of [1, SHOP_W - 2])
      for (const aspect of [390 / 844, 1.7])
        for (const x of [4.3, 4.55, 5.3, 6, 6.7, 7.45, 7.7]) {
          const goods = plan.shelves
            .filter((c) => c.x === side && c.z in tall)
            .map((c) => ({ c, at: goodSpot(plan, c), b: tall[`${c.z}` as keyof typeof tall] }))
          const known = heightsOf(plan, (c) => goods.find((g) => g.c === c)?.b)
          const [hero, tosha] = [[x, 4.45] as const, [x, 2.5] as const]
          const up = (u: number, v: number) => reaches(plan, known, u, v)
          const { shot } = filmed((u, v) => up(u + 0.5, v + 0.5) !== undefined, hero, tosha, undefined, up, 0, aspect)
          const things = [...till, ...goods.map(({ at, b }): Box => [at.x - b.x, at.z - b.z, at.x + b.x, at.z + b.z, COUNTER_TOP + b.high])]
          const at = `goods at ${side}, the player at ${x}, ${aspect.toFixed(2)}`
          for (const face of [faceOf(shot, hero, tosha, things), faceOf(shot, tosha, hero, things)]) expect.soft(face.seen, at).toBe(3)
        }
  })

  it('cuts neither the till nor what stands on it open', () => {
    for (const { at, shot: s } of shots) {
      const [yaw, pitch] = [s.yaw / DEG, s.pitch / DEG]
      const depth = (x: number, y: number, z: number) =>
        ((x - s.x) * Math.sin(yaw) + (z - s.z) * Math.cos(yaw)) * Math.cos(pitch) + (FLOOR + y - s.y) * Math.sin(pitch)
      const high = (x: number, y: number, z: number) =>
        (FLOOR + y - s.y) * Math.cos(pitch) - ((x - s.x) * Math.sin(yaw) + (z - s.z) * Math.cos(yaw)) * Math.sin(pitch)
      for (const [x0, z0, x1, z1, top] of till)
        for (let x = x0; x <= x1; x += 0.05)
          for (const z of [z0, z1]) {
            // (what is cut under the picture, or far to the side of it, is not seen)
            const aside = Math.abs((x - s.x) * Math.cos(yaw) - (z - s.z) * Math.sin(yaw))
            if (high(x, top, z) < -lens.half / s.zoom || aside > (lens.half / s.zoom) * 1.7) continue
            expect(depth(x, top, z), `${at}: ${x}, ${z}`).toBeLessThanOrEqual(s.clip)
          }
    }
  })

  it('knows what stands on the till as its dressing puts it there', () => {
    const dressing = (JSON5.parse(repoText('content/shop/rooms.dressing.json5')) as { entries: { id: string; wall?: string; at: number[][] }[] }).entries
    const things = dressing
      .filter((d) => !d.wall)
      .flatMap((d) => d.at.filter(([x, y, z]) => y === TILL_TOP && x! > 4 && x! < 8 && z! > 3 && z! < 4).map((at) => [d.id, at] as const))
    expect(things.length).toBeGreaterThanOrEqual(5)
    for (const [id, [x, , z]] of things) {
      if (id === 'shop:ledger') continue // (it lies flat)
      expect(
        ON_TILL.some(([x0, z0, x1, z1]) => x! > x0 && x! < x1 && z! > z0 && z! < z1),
        id,
      ).toBe(true)
    }
  })
})

describe('a talk over a desk', () => {
  /** The keeper sits behind it with their back to the wall. */
  const desk = (x: number, z: number) => z === 2 && x >= 7 && x <= 10
  it.each([
    ['across', [9, 3.45]],
    ['from the left', [8.1, 3.45]],
    ['from the right', [9.9, 3.45]],
    ['at the left end', [6.7, 3.45]],
    ['at the right end', [11.3, 3.45]],
  ] as const)('is filmed from before it, hardly from higher than usual: the player stands %s', (_, hero) => {
    const { shot, rise } = filmed(desk, hero, [9, 1.3], 0)
    expect(Math.abs(angleDiff(shot.yaw, 0))).toBeLessThanOrEqual(FRONT)
    expect(rise).toBeLessThanOrEqual(8)
  })

  it('from the end of a bench the hero is not filmed through it', () => {
    // (the player has stepped back from its edge: `elbow`)
    const [hero, mentor] = [[5.55, 6.7] as const, [7.5, 5.12] as const]
    const { shot } = filmed((x, z) => z === 6 && x >= 6 && x <= 8, hero, mentor, 0)
    const bench: Box[] = [[6, 6, 9, 7, 1]]
    expect(faceOf(shot, hero, mentor, bench).seen).toBeGreaterThanOrEqual(2)
    expect(faceOf(shot, mentor, hero, bench).seen).toBe(3)
  })

  it('whoever sits raised behind it is seen over it no worse than standing', () => {
    for (const x of [8.1, 9, 9.9]) {
      const [stands, sits] = [0, 0.3].map((seat) => filmed(desk, [x, 3.45], [9, 1.3], 0, undefined, seat))
      expect(sits!.rise).toBe(0)
      expect(sits!.hidden).toBeLessThanOrEqual(stands!.hidden)
    }
  })

  it('the side taken is kept as the player steps up, when the usual view is square to neither', () => {
    const taken = filmed(desk, [10.65, 3.45], [9, 1.3], 0)
    for (const step of [-0.3, -0.1, 0.1, 0.3]) {
      const input: ShotInput = { ...taken, px: taken.px + step, pz: taken.pz - step }
      keepSide(Object.assign(input, { px: taken.px, pz: taken.pz }), shotFor)
      input.px += step
      input.pz -= step
      expect(Math.abs(angleDiff(shotFor(input).yaw, taken.shot.yaw))).toBeLessThan(20)
    }
  })
})
