import { describe, expect, it } from 'vitest'
import { People, Walking, type WalkGround } from '../../../src/engine/world/land/walk'
import { Crowd } from '../../../src/plugins/player/crowd'

const flat: WalkGround = { top: () => 1, thing: () => -1 }
const R = 0.3
const walk = (people: Array<[number, number]>, vx: number, seconds: number, patience = 0.6, z = 5) => {
  const walker = new Walking(flat, { radius: R, step: 1, drop: 1 })
  const crowd = new Crowd()
  const b = { x: 3, y: 1, z }
  const track: Array<{ x: number; z: number }> = []
  for (let t = 0; t < seconds; t += 1 / 30) {
    walker.people.clear()
    for (const [x, pz] of people) walker.people.add(x, pz, 0.24)
    crowd.settle(walker.people, b.x, b.z, R)
    const was = b.x
    const wasZ = b.z
    walker.move(b, vx / 30, 0)
    crowd.walked(walker.people, Math.abs(vx), Math.hypot(b.x - was, b.z - wasZ) * 30, 1 / 30, patience)
    track.push({ x: b.x, z: b.z })
  }
  return { b, track }
}

describe('people in the way', () => {
  it('are stopped at, not walked through', () => {
    const { b } = walk([[5, 5]], 2.4, 1.2)
    expect(b.x).toBeLessThan(5 - 0.53)
  })
  it('are gone round when one is a little to the side', () => {
    const { b, track } = walk([[5, 5]], 2.4, 2.5, 60, 5.2)
    expect(b.x).toBeGreaterThan(6)
    for (const p of track) expect(Math.hypot(p.x - 5, p.z - 5)).toBeGreaterThan(0.5)
  })
  it('shut nobody in: leaning on them long enough, one squeezes past, and then they are solid again', () => {
    expect(walk([[5, 5]], 2.4, 4).b.x).toBeGreaterThan(6)
    const again = walk(
      [
        [5, 5],
        [7, 5],
      ],
      2.4,
      2.4,
    )
    expect(again.b.x).toBeLessThan(7)
  })
  it('walking into one who stands moves them aside', () => {
    const { b } = walk([[3.2, 5]], 0, 0.5)
    expect(Math.hypot(b.x - 3.2, b.z - 5)).toBeGreaterThan(0.53)
  })
  it('are kept without garbage', () => {
    const p = new People()
    p.add(1, 2, 3)
    p.clear()
    p.add(4, 5, 6)
    expect([p.count, p.x.length, p.x[0]]).toEqual([1, 1, 4])
  })
})
