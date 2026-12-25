import { describe, expect, it } from 'vitest'
import {
  bugFleeModeForPlace,
  bugGaitFor,
  bugHopHeight,
  bugPause,
  bugScaleForSpecies,
  bugTakeoff,
  computeBugPosture,
  followPosture,
  mixPosture,
  newPosture,
  type BugPosture,
  easeBugSpeed,
  shouldScareBug,
  smoothBugHeading,
  stepSmoothLanding,
  type BugGait,
} from '../../../src/plugins/bugs/behavior'

const gait = (g: Partial<BugGait>): BugGait => ({
  speed: 1,
  pauseMin: 0,
  pauseMax: 0,
  wingRate: 0,
  wingSwing: 0,
  wingRest: 0,
  bob: 0,
  bobRate: 0,
  lean: 0,
  hop: 0,
  glide: 0,
  look: 0,
  breath: 0,
  stretch: 0,
  hopPitch: 0,
  ...g,
})
const BUTTERFLY = gait({ speed: 0.8, wingRate: 9, wingSwing: 1, wingRest: 0.4, bob: 0.07, bobRate: 4.6, lean: 0.14 })
const DRAGONFLY = gait({ speed: 2.6, pauseMin: 0.7, pauseMax: 2, wingRate: 55, wingSwing: 0.16, bob: 0.012, bobRate: 3, lean: 0.07 })
const BEETLE = gait({ pauseMin: 0.6, pauseMax: 2.6, lean: 0.05 })

describe('how insects behave (HEY-118)', () => {
  it('a running step scares a bug within its radius, a walking one does not', () => {
    const opts = { runRadius: 2.0, walkRadius: 0 }
    expect(shouldScareBug(5, 5, 6.5, 5, 'run', opts, 0)).toBe(true)
    expect(shouldScareBug(5, 5, 5.5, 5, 'walk', opts, 0)).toBe(false)
  })

  it('a walking step scares a bug only from close by, a sneaking one never (HEY-162)', () => {
    const opts = { runRadius: 2.0, walkRadius: 0.45 }
    expect(shouldScareBug(5, 5, 5.4, 5, 'walk', opts, 0)).toBe(true)
    expect(shouldScareBug(5, 5, 5.5, 5, 'walk', opts, 0)).toBe(false)
    expect(shouldScareBug(5, 5, 5.1, 5, 'sneak', opts, 0)).toBe(false)
    expect(shouldScareBug(5, 5, 5.1, 5, undefined, opts, 0)).toBe(false)
  })

  it('turns towards a new heading by its turn rate, not at once', () => {
    // half a turn away, 4 rad/s for a tenth of a second: 0.4 rad of it, either way round
    expect(Math.abs(smoothBugHeading(0, Math.PI, 4, 0.1))).toBeCloseTo(0.4)
    expect(smoothBugHeading(0, 0.1, 4, 0.1)).toBeCloseTo(0.1)
  })

  it('lands by flying home at its speed, not by jumping there', () => {
    const pos = { x: 1, y: 1.4, z: 1 }
    const home = { x: 0, y: 1, z: 0 }
    const far = Math.hypot(1, 0.4, 1)
    expect(stepSmoothLanding(pos, home, 1.0, 0.1)).toBe(false)
    expect(Math.hypot(pos.x - home.x, pos.y - home.y, pos.z - home.z)).toBeCloseTo(far - 0.1)
    for (let i = 0; i < 60 && !stepSmoothLanding(pos, home, 1.0, 0.1); i++);
    expect(pos).toEqual(home)
  })

  it('is drawn larger for a larger species', () => {
    expect(bugScaleForSpecies(1, 6)).toBeGreaterThan(bugScaleForSpecies(1, 1))
  })

  it('flees the way its place and its wings allow', () => {
    expect(bugFleeModeForPlace('rocks', false)).toBe('hide')
    expect(bugFleeModeForPlace('water', false)).toBe('dart')
    expect(bugFleeModeForPlace('water', true)).toBe('takeoff')
    expect(bugFleeModeForPlace('flowers', true)).toBe('takeoff')
    expect(bugFleeModeForPlace('ground', false)).toBe('skitter')
  })

  it('beats its wings in flight', () => {
    const flight = computeBugPosture('air', true, 0, 'flutter', BUTTERFLY, true, 0.5)
    expect(flight.wingAmp).toBeGreaterThan(0)
  })

  it('moves each body plan its own way: deep slow flaps, a fast shallow beat, a crawl that rocks only while walking', () => {
    const peak = (flap: 'flutter' | 'buzz', gait: BugGait) => {
      let max = 0
      let bob = 0
      for (let t = 0; t < 4; t += 0.004) {
        const p = computeBugPosture('air', true, 0, flap, gait, true, t)
        max = Math.max(max, p.wingAmp)
        bob = Math.max(bob, Math.abs(p.bobY))
      }
      return { max, bob }
    }
    const butterfly = peak('flutter', BUTTERFLY)
    const dragonfly = peak('buzz', DRAGONFLY)
    expect(butterfly.max).toBeGreaterThan(dragonfly.max * 2.5)
    expect(butterfly.bob).toBeGreaterThan(dragonfly.bob * 3)
    // …and beats them about three times as often (35 beats to 11 in these four seconds)
    const beats = (flap: 'flutter' | 'buzz', gait: BugGait) => {
      let n = 0
      let last = 0
      let rising = false
      for (let t = 0; t < 4; t += 0.004) {
        const amp = computeBugPosture('air', true, 0, flap, gait, true, t).wingAmp
        if (rising && amp < last) n++
        rising = amp > last
        last = amp
      }
      return n
    }
    expect(beats('buzz', DRAGONFLY)).toBeGreaterThan(beats('flutter', BUTTERFLY) * 2.5)
    // a hovering dragonfly holds level, a darting one leans into it
    const hover = computeBugPosture('air', true, 0, 'buzz', DRAGONFLY, false, 0)
    const dart = computeBugPosture('air', true, 0, 'buzz', DRAGONFLY, true, 0)
    expect(Math.abs(dart.pitch)).toBeGreaterThan(Math.abs(hover.pitch))

    // a beetle has no wing beat and no bob; it rocks while it walks and holds still in a pause
    for (let t = 0.05; t < 2; t += 0.13) {
      const still = computeBugPosture('ground', false, 0, 'flutter', BEETLE, false, t)
      expect(still).toMatchObject({ pitch: 0, roll: 0, bobY: 0, wingAmp: 0 })
    }
    let rock = 0
    for (let t = 0; t < 2; t += 0.01) rock = Math.max(rock, Math.abs(computeBugPosture('ground', false, 0, 'flutter', BEETLE, true, t).roll))
    expect(rock).toBeGreaterThan(0.03)
    // the posture is written into the object given (no allocation per frame)
    const out = { pitch: 0, roll: 0, bobY: 0, wingAmp: 0, yaw: 0, squash: 1, stretch: 1 }
    expect(computeBugPosture('air', true, 0, 'buzz', DRAGONFLY, true, 1, out)).toBe(out)
  })

  const samples = <T>(f: (t: number) => T) => Array.from({ length: 2000 }, (_, i) => f(i * 0.01))

  it('a gliding butterfly holds its wings still for a part of the time, and the downstroke is the quicker one', () => {
    // a butterfly that glides holds its wings still for a part of the time; one that does not never does
    const still = (g: BugGait) => {
      const w = samples((t) => computeBugPosture('air', true, 0, 'flutter', g, true, t).wingAmp)
      return w.filter((v, i) => i > 0 && Math.abs(v - w[i - 1]!) < 1e-4).length / w.length
    }
    expect(still(gait({ ...BUTTERFLY, glide: 0.25 }))).toBeGreaterThan(0.1)
    expect(still(BUTTERFLY)).toBeLessThan(0.02)
    // the downstroke is quicker than the upstroke: the wings spend more time opening than shutting
    const beat = samples((t) => computeBugPosture('air', true, 0, 'flutter', BUTTERFLY, true, t).wingAmp)
    const rising = beat.filter((v, i) => i > 0 && v > beat[i - 1]!).length
    const falling = beat.filter((v, i) => i > 0 && v < beat[i - 1]!).length
    expect(falling).toBeGreaterThan(rising * 1.3)
  })

  it('paused, a beetle or a hovering dragonfly looks about; walking, it looks ahead', () => {
    // paused on the ground a beetle looks about: it turns its body, holds, turns back; walking it looks ahead
    const looker = gait({ ...BEETLE, look: 0.3 })
    const yaws = samples((t) => computeBugPosture('ground', false, 0, 'flutter', looker, false, t).yaw)
    expect(Math.max(...yaws)).toBeGreaterThan(0.25)
    expect(Math.min(...yaws)).toBeLessThan(-0.25)
    expect(Math.max(...yaws.map(Math.abs))).toBeLessThanOrEqual(0.3 + 1e-9)
    // (held: most of the time it is near one side or the other, not sweeping)
    expect(yaws.filter((y) => Math.abs(y) > 0.24).length / yaws.length).toBeGreaterThan(0.5)
    expect(computeBugPosture('ground', false, 0, 'flutter', looker, true, 1.7).yaw).toBe(0)
    expect(computeBugPosture('ground', false, 1, 'flutter', looker, true, 1.7).yaw).toBe(0)
    // a hovering dragonfly turns on the spot too
    expect(Math.max(...samples((t) => computeBugPosture('air', true, 0, 'buzz', gait({ ...DRAGONFLY, look: 0.5 }), false, t).yaw))).toBeGreaterThan(0.4)
  })

  it('breathes at rest and not on the move', () => {
    // at rest it breathes: a little taller, a little lower; on the move it does not
    const breather = gait({ ...BEETLE, breath: 0.04 })
    const heights = samples((t) => computeBugPosture('ground', false, 0, 'flutter', breather, false, t).squash)
    expect(Math.max(...heights)).toBeCloseTo(1.04, 2)
    expect(Math.min(...heights)).toBeCloseTo(0.96, 2)
    expect(computeBugPosture('ground', false, 0, 'flutter', breather, true, 0.4).squash).toBe(1)
  })

  it('a creeper stretches out and draws up as it goes, and lies still when it stops', () => {
    // a creeper stretches out and draws up as it goes, and lies still when it stops
    const creeper = gait({ speed: 0.3, stretch: 0.1 })
    const lengths = samples((t) => computeBugPosture('ground', false, 0, 'flutter', creeper, true, t).stretch)
    expect(Math.max(...lengths)).toBeCloseTo(1.1, 2)
    expect(Math.min(...lengths)).toBeCloseTo(0.9, 2)
    expect(computeBugPosture('ground', false, 0, 'flutter', creeper, false, 0.4).stretch).toBe(1)
  })

  it('a hopper noses up as it leaves the ground and down as it comes in', () => {
    // a hopper noses up as it leaves the ground and down as it comes in; not hopping, it is level
    const hopper = gait({ speed: 5, hop: 0.4, hopPitch: 0.5 })
    const out = { pitch: 0, roll: 0, bobY: 0, wingAmp: 0, yaw: 0, squash: 1, stretch: 1 }
    expect(computeBugPosture('ground', false, 0, 'flutter', hopper, true, 0, out, 0.1).pitch).toBeGreaterThan(0.3)
    expect(computeBugPosture('ground', false, 0, 'flutter', hopper, true, 0, out, 0.5).pitch).toBeCloseTo(0)
    expect(computeBugPosture('ground', false, 0, 'flutter', hopper, true, 0, out, 0.9).pitch).toBeLessThan(-0.3)
    expect(computeBugPosture('ground', false, 0, 'flutter', hopper, false, 0, out).pitch).toBe(0)
  })

  it('tells the gait from the species or its wings', () => {
    expect(bugGaitFor('dragonfly', 'buzz', true)).toBe('dragonfly')
    expect(bugGaitFor(undefined, 'buzz', true)).toBe('bee')
    expect(bugGaitFor(undefined, 'flutter', true)).toBe('butterfly')
    expect(bugGaitFor(undefined, 'flutter', false)).toBe('beetle')
  })

  it('pauses within the gait', () => {
    expect(bugPause(DRAGONFLY, 0)).toBe(DRAGONFLY.pauseMin)
    expect(bugPause(DRAGONFLY, 0.999)).toBeLessThan(DRAGONFLY.pauseMax)
    expect(bugPause(BUTTERFLY, 0.7)).toBe(0)
  })

  it('eases a dart: slow off the mark, full speed mid-way, slow again on arrival, never below the floor', () => {
    expect(easeBugSpeed(3, 0.05, 0.7, 0.25, 0.12)).toBeCloseTo(0.2)
    expect(easeBugSpeed(3, 1, 0.7, 0.25, 0.12)).toBe(1)
    expect(easeBugSpeed(0.35, 1, 0.7, 0.25, 0.12)).toBeCloseTo(0.5)
    expect(easeBugSpeed(0, 0, 0.7, 0.25, 0.12)).toBe(0.12)
    expect(easeBugSpeed(0.01, 1, 0, 0, 0.12)).toBe(1)
  })

  it('arcs a hop from the ground and back to it', () => {
    expect(bugHopHeight(2, 2, 0.4)).toBe(0)
    expect(bugHopHeight(1, 2, 0.4)).toBeCloseTo(0.4)
    expect(bugHopHeight(0, 2, 0.4)).toBe(0)
    expect(bugHopHeight(1, 2, 0)).toBe(0)
    expect(bugHopHeight(0, 0, 0.4)).toBe(0)
  })
})

describe('one thing it does passing into another', () => {
  const at = (over: Partial<BugPosture>): BugPosture => ({ ...newPosture(), ...over })

  it('crouches before it springs off, gathers speed and shrinks only at the end', () => {
    const out = { speed: 0, size: 0, squash: 0 }
    const when = (t: number) => ({ ...bugTakeoff(t, 0.1, 0.25, 2.2, out) })
    expect(when(0)).toEqual({ speed: 0, size: 1, squash: 1 })
    expect(when(0.09)).toMatchObject({ speed: 0, size: 1 })
    expect(when(0.09).squash).toBeLessThan(0.75)
    expect(when(0.2).speed).toBeGreaterThan(0)
    expect(when(0.2).speed).toBeLessThan(1)
    expect(when(1.2)).toMatchObject({ speed: 1, size: 1 })
    expect(when(2.2).size).toBe(0)
    let last = when(0).squash
    for (let t = 0; t < 1; t += 1 / 120) {
      expect(Math.abs(when(t).squash - last)).toBeLessThan(0.12)
      last = when(t).squash
    }
  })

  it('mixes sitting and flying, and turns the body over without holding back the wings', () => {
    expect(mixPosture(at({ wingAmp: 1, squash: 1 }), at({ wingAmp: 0, squash: 2 }), 0.25)).toMatchObject({ wingAmp: 0.75, squash: 1.25 })
    const held = followPosture(at({}), at({ yaw: 1, wingAmp: 0.8, bobY: 0.1 }), 0.2)
    expect(held).toMatchObject({ yaw: 0.2, wingAmp: 0.8, bobY: 0.1 })
  })

  it('keeps its wing beat when it takes fright', () => {
    const calm = computeBugPosture('air', true, 0, 'flutter', BUTTERFLY, true, 90, newPosture(), -1, 12).wingAmp
    expect(Math.abs(computeBugPosture('air', true, 0.01, 'flutter', BUTTERFLY, true, 90, newPosture(), -1, 12.1).wingAmp - calm)).toBeLessThan(0.1)
  })
})
