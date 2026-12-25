/** Insects walk on their feet: a foot that is down stays where it is, whatever the body does over it. */
import { describe, expect, it } from 'vitest'
import { insectPlan } from '../../src/shared/insectLegs'
import { GROUND, HILLS, insect, INSECTS, standIn, TRUNK, walkers } from '../helpers/insects'

/** How far a planted foot may be drawn from where it was put down (blocks): less than a pixel at the closest zoom. */
const SLIP = 0.003

describe('insects on their feet', () => {
  it('every insect has a model with its legs on bones', () => {
    expect(INSECTS.length).toBeGreaterThan(55)
    for (const id of INSECTS) for (const l of insectPlan(insect(id)).legs) expect(l.thigh, id).toBeGreaterThan(0.1)
  })

  it.each(walkers())('%s: feet that are down do not slide', (id) => {
    for (const [name, on] of [
      ['ground', GROUND],
      ['hills', HILLS],
      ['trunk', TRUNK],
    ] as const) {
      const w = standIn(id)
      const path = w.walk(on, 14)
      expect(path.slip, `${name}: a planted foot moves`).toBeLessThan(SLIP)
      expect(path.short, `${name}: a leg does not reach its foot`).toBeLessThan(SLIP)
      expect(path.steps, `${name}: it steps`).toBeGreaterThan(10)
      expect(path.jump, `${name}: a foot jumps`).toBeLessThan(0.12)
    }
  })

  it('six legs stand on three at least, a spider on four', () => {
    for (const [id, least] of [
      ['ant', 3],
      ['ladybug', 3],
      ['garden_spider', 4],
    ] as const)
      expect(standIn(id).walk(GROUND, 8, least).few, id).toBeLessThan(0.04)
  })

  it('stops with its feet under it and then stands quite still', () => {
    const w = standIn('ant')
    w.walk(GROUND, 3)
    w.rest(GROUND, 4)
    expect(w.body.feet.settled).toBe(true)
    const before = [...w.body.feet.a, ...w.body.feet.b]
    w.rest(GROUND, 2)
    expect([...w.body.feet.a, ...w.body.feet.b]).toEqual(before)
    for (const s of w.body.feet.step) expect(s).toBe(-1)
  })

  it('turns on the spot by stepping round', () => {
    const w = standIn('stag_beetle')
    const turned = w.turn(GROUND, Math.PI, 1.6)
    expect(turned.steps).toBeGreaterThan(5)
    expect(turned.slip).toBeLessThan(SLIP)
    expect(turned.short).toBeLessThan(SLIP)
  })

  it('leans with a slope and lies along it', () => {
    const w = standIn('ladybug')
    const slope = 0.35
    w.pose.heading = 0
    w.rest({ curve: 0, height: (_a, b) => b * slope }, 2)
    const up = w.up()
    expect(Math.atan2(-up[2], up[1])).toBeCloseTo(Math.atan(slope), 1)
  })

  it('on a trunk its belly is to the bark and its feet are on it', () => {
    const w = standIn('stag_beetle')
    w.rest(TRUNK, 1, { x: 3, z: 5 })
    const up = w.up()
    const [x, , z] = w.body.at
    const out = Math.hypot(x - 3, z - 5)
    expect((up[0] * (x - 3) + up[2] * (z - 5)) / out).toBeGreaterThan(0.98)
    for (const toe of w.toes()) expect(Math.abs(Math.hypot(toe[0] - 3, toe[2] - 5) - 1 / TRUNK.curve)).toBeLessThan(0.012)
  })

  it('a pill bug rolls up into a ball that stands on the ground, and unrolls', () => {
    const w = standIn('pill_bug')
    w.rest(GROUND, 1)
    const long = w.spread()
    w.pose.curl = 1
    w.rest(GROUND, 0.1)
    const ball = w.spread()
    expect(ball.long).toBeLessThan(long.long * 0.75)
    expect(ball.low).toBeGreaterThan(-0.03)
    expect(ball.low).toBeLessThan(0.05)
    expect(ball.high).toBeGreaterThan(long.high * 1.2)
    w.pose.curl = 0
    w.rest(GROUND, 1)
    expect(w.spread().long).toBeCloseTo(long.long, 3)
  })
})
