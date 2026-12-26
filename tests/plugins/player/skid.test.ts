/** One slides out of a real run, not out of a walk or a hop, and not when one runs on. */
import { expect, it } from 'vitest'
import { steer } from '../../../src/plugins/player/physics'
import { Skid, SkidConfig } from '../../../src/plugins/player/skid'

const cfg = SkidConfig.parse(undefined)
const DT = 1 / 60
const WALK = 2.4

/** Goes at `pace` for so long, then lets go: how many slides began and how far one got after. */
function go(pace: number, seconds: number) {
  const skid = new Skid()
  const v = { vx: 0, vz: 0 }
  let begun = 0
  let far = 0
  for (let t = 0; t < seconds + 2; t += DT) {
    const want = t < seconds ? pace : 0
    if (skid.tick(v.vz, want, WALK, DT, cfg)) begun++
    steer(v, 0, want, { acceleration: 6, deceleration: skid.on ? cfg.brakes : 9, turnRate: 9 }, DT)
    if (!want) far += v.vz * DT
  }
  return { begun, far, on: skid.on }
}

it('slides once out of a run, a little further than one stops otherwise', () => {
  const run = go(3.3, 2)
  expect(run.begun).toBe(1)
  expect(run.on).toBe(false)
  expect(run.far).toBeGreaterThan(3.3 / 9)
  expect(run.far).toBeLessThan(0.7)
})

it('does not out of a walk, nor out of two steps of a run', () => {
  expect(go(2.4, 2).begun).toBe(0)
  expect(go(3.3, 0.4).begun).toBe(0)
})

it('a scene that takes the player in the middle of a slide ends it: their feet step again', () => {
  const skid = new Skid()
  for (let t = 0; t < 1; t += DT) skid.tick(3.3, 3.3, WALK, DT, cfg)
  expect(skid.tick(3.3, 0, WALK, DT, cfg)).toBe(true)
  expect(skid.stop()).toBe(true)
  expect([skid.on, skid.stop()]).toEqual([false, false])
  // …and the run before the scene does not count after it
  expect(skid.tick(3.3, 0, WALK, DT, cfg)).toBe(false)
})
