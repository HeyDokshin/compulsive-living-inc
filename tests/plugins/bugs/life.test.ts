/** What insects are about, over a made-up world: nothing here is drawn. */
import { describe, expect, it } from 'vitest'
import { Config } from '../../../src/plugins/bugs/config'
import { bereft, frighten, live, newLife, type Around, type BugLife } from '../../../src/plugins/bugs/life'
import type { BugFleeMode, BugGaitName } from '../../../src/plugins/bugs/behavior'
import type { Place } from '../../../src/plugins/bugs/spots'
import { seededRandom } from '../../../src/engine/util/random'

const cfg = Config.parse({})
const DT = 1 / 60

function world(over: Partial<Around> = {}) {
  const rings: Array<[number, number]> = []
  const env: Around = { cfg, rand: seededRandom(7), land: () => 0, free: () => true, side: () => 0.4, ring: (x, z) => void rings.push([x, z]), ...over }
  return { env, rings }
}
const GROUND = { curve: 0, height: () => 0 }

function bug(env: Around, gait: BugGaitName, place: Place, mode: BugFleeMode, over: Partial<BugLife> = {}, at = { x: 0, y: 0, z: 0, heading: 0 }): BugLife {
  return newLife(
    {
      place,
      gait: cfg.gaits[gait],
      flier: false,
      cased: false,
      wide: 0.12,
      long: 0.15,
      on: GROUND,
      trunk: null,
      rock: null,
      around: { x: 0, z: 0 },
      mode,
      ...over,
    },
    at,
    env,
  )
}
const run = (b: BugLife, env: Around, seconds: number, each: (b: BugLife, t: number) => void = () => {}) => {
  for (let t = 0; t < seconds; t += DT) {
    const gone = live(b, DT, env)
    each(b, t)
    if (gone) return t
  }
  return null
}

describe('the life of an insect', () => {
  it('on the ground walks in runs with rests between, never sideways, within its bounds', () => {
    const { env } = world()
    const b = bug(env, 'beetle', 'ground', 'run')
    const did = new Set<string>()
    let was = { x: b.x, z: b.z }
    let far = 0
    run(b, env, 90, () => {
      did.add(b.doing)
      const [dx, dz] = [b.x - was.x, b.z - was.z]
      expect(Math.abs(dx * Math.cos(b.heading) - dz * Math.sin(b.heading))).toBeLessThan(1e-9)
      far += Math.hypot(dx, dz)
      was = { x: b.x, z: b.z }
      expect(Math.hypot(b.x, b.z)).toBeLessThan(cfg.roam + 0.2)
    })
    expect(did).toEqual(new Set(['rest', 'go']))
    expect(far).toBeGreaterThan(3)
  })

  it('does not walk where it may not be', () => {
    const { env } = world({ free: (x) => x < 0.5 })
    const b = bug(env, 'scurry', 'ground', 'run')
    run(b, env, 60, () => expect(b.x).toBeLessThan(0.55))
  })

  it('on a trunk climbs up and down and round it, on the bark all the time', () => {
    const { env } = world()
    const curve = 1 / 0.2
    const b = bug(
      env,
      'beetle',
      'trees',
      'fly',
      { on: { curve, height: () => 0 }, trunk: { x: 5, y: 0, z: 9 }, around: { x: 5, z: 9 } },
      { x: 0, y: 0.7, z: 0, heading: 0 },
    )
    let [low, high, left, right] = [9, 0, 0, 0]
    run(b, env, 240, () => {
      expect(Math.hypot(b.x - 5, b.z - 9)).toBeCloseTo(0.2, 6)
      low = Math.min(low, b.y)
      high = Math.max(high, b.y)
      left = Math.min(left, b.a)
      right = Math.max(right, b.a)
    })
    expect(high - low).toBeGreaterThan(0.4)
    expect(high).toBeLessThanOrEqual(cfg.trunkHigh + 0.02)
    expect(low).toBeGreaterThanOrEqual(cfg.trunkLow - 0.02)
    expect(right - left).toBeGreaterThan(0.1)
    expect(Math.max(right, -left)).toBeLessThanOrEqual(cfg.trunkRound / curve + 0.03)
  })

  it('by a rock comes out from under it and goes round at its foot', () => {
    const { env } = world()
    const rock = { low: 0, high: 0, rows: 1, r: new Float32Array(24).fill(0.4), mean: 0.4 }
    const b = bug(env, 'creeper', 'rocks', 'curl', { rock }, { x: 0, y: 0, z: 0.28, heading: 0 })
    run(b, env, 20)
    for (let i = 0; i < 12; i++) {
      run(b, env, 5)
      expect(Math.hypot(b.x, b.z)).toBeGreaterThan(0.45)
      expect(Math.hypot(b.x, b.z)).toBeLessThan(0.75)
    }
  })

  it('a hopper turns, crouches, flies in an arc and lands', () => {
    const { env } = world()
    const b = bug(env, 'hopper', 'ground', 'hop')
    const order: string[] = []
    let top = 0
    run(b, env, 40, () => {
      if (order.at(-1) !== b.doing) order.push(b.doing)
      top = Math.max(top, b.high)
      if (b.doing !== 'air' && b.doing !== 'rest') expect(b.high).toBeLessThan(0.02)
    })
    expect(order.join(' ')).toContain('rest go crouch air rest')
    expect(top).toBeGreaterThan(0.2)
  })

  it('a skater goes by strokes: a jerk, a glide, a ring on the water each time', () => {
    const { env, rings } = world()
    const b = bug(env, 'skater', 'water', 'row')
    let fastest = 0
    let slowest = 9
    run(b, env, 30, () => {
      if (b.doing !== 'go') return
      fastest = Math.max(fastest, b.v)
      if (rings.length > 1) slowest = Math.min(slowest, b.v)
    })
    expect(rings.length).toBeGreaterThan(10)
    expect(fastest).toBeGreaterThan(slowest * 2)
  })

  it('a butterfly sits on its flower, flies about it and comes back down onto it', () => {
    const { env } = world()
    const b = bug(env, 'butterfly', 'flowers', 'fly', { flier: true, on: { curve: 0, height: () => 1 } }, { x: 3, y: 1, z: 3, heading: 0 })
    const sat: number[] = []
    let flew = 0
    let was = { x: b.x, y: b.y, z: b.z }
    run(b, env, 60, (_b, t) => {
      if (b.flying) flew++
      else sat.push(t)
      expect(Math.hypot(b.x - was.x, b.y - was.y, b.z - was.z), 'no jump').toBeLessThan(0.05)
      was = { x: b.x, y: b.y, z: b.z }
      if (!b.flying) expect(Math.hypot(b.x - 3, b.y - 1, b.z - 3)).toBeLessThan(0.05)
      expect(b.y).toBeGreaterThan(0.99)
    })
    expect(flew).toBeGreaterThan(600)
    expect(sat.at(-1)! - sat[0]!).toBeGreaterThan(20)
  })

  it('a dragonfly hovers and darts', () => {
    const { env } = world()
    const b = bug(env, 'dragonfly', 'air', 'fly', { flier: true }, { x: 0, y: 1.5, z: 0, heading: 0 })
    let [still, fast, n] = [0, 0, 0]
    run(b, env, 60, () => {
      const v = Math.hypot(b.vx, b.vz)
      n++
      if (v < 0.1) still++
      if (v > 1.6) fast++
    })
    expect(still / n).toBeGreaterThan(0.2)
    expect(fast / n).toBeGreaterThan(0.1)
  })
})

describe('an insect in fright', () => {
  it('a beetle opens its wing cases before it lets go', () => {
    const { env } = world()
    const b = bug(env, 'beetle', 'ground', 'fly', { cased: true })
    run(b, env, 0.1)
    frighten(b, 0, -1)
    let left = -1
    run(b, env, 3, (_b, t) => void (left < 0 && b.flying && (left = t)))
    expect(left).toBeGreaterThan(cfg.openTime)
    expect(b.y).toBeGreaterThan(1.5)
    expect(b.z).toBeGreaterThan(2)
  })

  it('a long one goes nearly straight up its trunk and comes down tail first', () => {
    const { env } = world()
    const curve = 1 / 0.2
    const b = bug(
      env,
      'creeper',
      'trees',
      'run',
      { on: { curve, height: () => 0 }, trunk: { x: 0, y: 0, z: 0 }, long: 0.34 },
      { x: 0, y: 0.7, z: 0, heading: 0 },
    )
    let [low, high] = [9, 0]
    run(b, env, 240, () => {
      low = Math.min(low, b.y)
      high = Math.max(high, b.y)
      expect(Math.abs(b.heading)).toBeLessThan(0.5)
    })
    expect(high - low).toBeGreaterThan(0.3)
    expect(low, 'its tail is off the ground').toBeGreaterThan(0.34)
  })

  it.each(['run', 'fly', 'hop', 'curl'] as const)('when its tree is felled it does not stay in the air (%s)', (mode) => {
    const { env } = world()
    const on = { curve: 5, height: () => 0 }
    const b = bug(
      env,
      mode === 'hop' ? 'hopper' : 'beetle',
      'trees',
      mode,
      { on, trunk: { x: 5, y: 0, z: 9 }, cased: mode === 'fly' },
      { x: 0, y: 0.8, z: 0, heading: 0 },
    )
    run(b, env, 2)
    bereft(b, GROUND, 5, 8)
    let was = b.y + b.high
    let landed = false
    const gone = run(b, env, 9, (_b, t) => {
      const y = b.y + b.high
      expect(Math.abs(y - was), 'no jump').toBeLessThan(0.08)
      was = y
      if (t > 0.6 && mode !== 'fly' && b.doing !== 'air') expect(y).toBeLessThan(0.02)
      landed ||= y < 0.001
    })
    expect(gone === null).toBe(mode === 'curl')
    expect(landed).toBe(mode !== 'fly')
    if (mode === 'fly') expect(b.y).toBeGreaterThan(1.5)
  })

  it('what has no wings runs away on its feet and stays on the ground', () => {
    const { env } = world()
    const b = bug(env, 'scurry', 'ground', 'run')
    run(b, env, 0.1)
    frighten(b, 0, -1)
    const gone = run(b, env, 6, () => expect(b.y).toBe(0))
    expect(gone).not.toBeNull()
    expect(b.z).toBeGreaterThan(1)
  })

  it('by a rock it runs under it', () => {
    const { env } = world()
    const rock = { low: 0, high: 0, rows: 1, r: new Float32Array(24).fill(0.4), mean: 0.4 }
    const b = bug(env, 'scurry', 'rocks', 'run', { rock }, { x: 0, y: 0, z: 0.28, heading: 0 })
    run(b, env, 6)
    frighten(b, 0, 3)
    expect(run(b, env, 6)).not.toBeNull()
    expect(Math.hypot(b.x, b.z)).toBeLessThan(0.3)
  })

  it('a pill bug rolls up where it is, and after a while goes on', () => {
    const { env } = world()
    const b = bug(env, 'creeper', 'ground', 'curl')
    run(b, env, 5)
    frighten(b, 0, -1)
    const at = { x: b.x, z: b.z }
    expect(run(b, env, cfg.curlFor - 0.1)).toBeNull()
    expect(b.curl).toBe(1)
    expect({ x: b.x, z: b.z }).toEqual(at)
    run(b, env, 1)
    expect(b.curl).toBe(0)
    expect(b.fled).toBe(0)
  })

  it('a grasshopper goes in big hops', () => {
    const { env } = world()
    const b = bug(env, 'hopper', 'ground', 'hop')
    run(b, env, 0.1)
    frighten(b, 0, -1)
    let [top, hops, was] = [0, 0, 0]
    expect(
      run(b, env, 8, () => {
        top = Math.max(top, b.high)
        if (was > 0.02 && b.high <= 0.02) hops++
        was = b.high
      }),
    ).not.toBeNull()
    expect(top).toBeGreaterThan(cfg.gaits.hopper.hop * 1.2)
    expect(hops).toBeGreaterThan(0)
    expect(b.z).toBeGreaterThan(1.5)
  })
})
