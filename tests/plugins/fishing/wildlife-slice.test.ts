import { describe, expect, it } from 'vitest'
import {
  bugFleeModeForPlace,
  bugGaitFor,
  bugHopHeight,
  bugPause,
  bugScaleForSpecies,
  computeBugPosture,
  easeBugSpeed,
  shouldScareBug,
  smoothBugHeading,
  stepSmoothLanding,
  type BugGait,
} from '../../../src/plugins/bugs/behavior'
import {
  bobberArcPosition,
  freshRodAnim,
  reelBobberPosition,
  reelProgress,
  resetRodAnim,
  RodConfig,
  startCastAnim,
  startReelAnim,
  updateRodAnim,
  writeFishingLine,
} from '../../../src/plugins/fishing/rodAnim'
import { pickWaterFleeTarget, shouldScareByPlayer, stepOrganicSwim } from '../../../src/plugins/fishing/swim'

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

describe('wildlife vertical-slice prototypes (HEY-118)', () => {
  it('steers fish along curved water-safe paths and keeps fleeing fish inside water', () => {
    const isWater = (x: number, z: number) => x >= 2 && x <= 10 && z >= 2 && z <= 10
    const body = { x: 5.5, z: 5.5, heading: 0, speed: 0, phase: 0 }

    const headings: number[] = []
    for (let i = 0; i < 60; i++) {
      stepOrganicSwim(body, 9.5, 9.5, { maxSpeed: 0.6 }, isWater, 1 / 60)
      expect(isWater(Math.floor(body.x), Math.floor(body.z))).toBe(true)
      headings.push(body.heading)
    }
    // Non-linear curved path: heading evolves smoothly rather than staying locked to a constant line.
    const uniqueHeadings = new Set(headings.map((h) => h.toFixed(3)))
    expect(uniqueHeadings.size).toBeGreaterThan(10)

    // Flee target near shore (x=10) away from player at x=9 must still resolve to valid water.
    const flee = pickWaterFleeTarget(9.5, 5.5, Math.PI / 2, 5, isWater)
    expect(isWater(Math.floor(flee.x), Math.floor(flee.z))).toBe(true)
  })

  it('triggers scare on running within radius and ignores walking, standing, or cooldown', () => {
    const opts = { runRadius: 2.0, walkRadius: 0 }
    expect(shouldScareByPlayer(5, 5, 6.5, 5, 'run', opts, 0)).toBe(true)
    expect(shouldScareByPlayer(5, 5, 8.5, 5, 'run', opts, 0)).toBe(false)
    expect(shouldScareByPlayer(5, 5, 5.5, 5, 'walk', opts, 0)).toBe(false)
    expect(shouldScareByPlayer(5, 5, 5.5, 5, 'sneak', opts, 0)).toBe(false)
    expect(shouldScareByPlayer(5, 5, 5.5, 5, 'run', opts, 0.4)).toBe(false)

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

  it('synchronizes rod/line/bobber phases and resets cleanly on early cancel', () => {
    const rod = RodConfig.parse({})
    const anim = freshRodAnim()
    startCastAnim(anim, rod)
    expect(anim.phase).toBe('casting')

    // Mid-cast bobber arcs above the straight line between rod tip and water.
    const tip = { x: 0, y: 2, z: 0 }
    const water = { x: 0, y: 1, z: 3 }
    const mid = bobberArcPosition(tip, water, 0.5, 0, rod)
    expect(mid.y).toBeGreaterThan(1.5)

    // Finish cast -> floating -> nibbling -> biting -> reeling -> idle.
    updateRodAnim(anim, { hasCast: true, hasFish: false, biting: false, dip: 0 }, 0.35, rod)
    expect(anim.phase).toBe('floating')
    updateRodAnim(anim, { hasCast: true, hasFish: true, biting: false, dip: 0.35 }, 0.1, rod)
    expect(anim.phase).toBe('nibbling')
    updateRodAnim(anim, { hasCast: true, hasFish: true, biting: true, dip: 1 }, 0.1, rod)
    expect(anim.phase).toBe('biting')
    expect(anim.lineTension).toBeGreaterThan(0.75)

    // Catenary line writes finite coordinates into preallocated buffer.
    const buf = new Float32Array((8 + 1) * 3)
    writeFishingLine(buf, 8, tip, water, anim.lineTension, 1.0, rod)
    expect(buf[0]).toBe(0)
    expect(buf[buf.length - 1]).toBe(3)
    for (const v of buf) expect(Number.isFinite(v)).toBe(true)

    // Early cancel or reel resets cleanly to idle.
    startReelAnim(anim, rod)
    updateRodAnim(anim, { hasCast: false, hasFish: false, biting: false, dip: 0 }, rod.reelSeconds / 2, rod)
    // (the reel-in is seen: half way through the rod still leans back and the bobber is between water and rod)
    expect(anim.phase).toBe('reeling')
    expect(anim.rodPitch).toBeGreaterThan(0)
    expect(reelProgress(anim, rod)).toBeCloseTo(0.5)
    const back = reelBobberPosition(water, tip, 0.5, rod, { x: 0, y: 0, z: 0 })
    expect(back.z).toBeCloseTo(1.5)
    expect(back.y).toBeCloseTo(1.5 + rod.reelLift)
    expect(reelBobberPosition(water, tip, 0, rod, back)).toEqual(water)
    expect(reelBobberPosition(water, tip, 1, rod, back).y).toBeCloseTo(tip.y)
    updateRodAnim(anim, { hasCast: false, hasFish: false, biting: false, dip: 0 }, rod.reelSeconds, rod)
    expect(anim.phase).toBe('idle')
    expect(reelProgress(anim, rod)).toBe(1)
    expect(anim.lineTension).toBe(0)

    startCastAnim(anim, rod)
    resetRodAnim(anim)
    expect(anim.phase).toBe('idle')
  })

  it('provides smooth bug heading, non-teleporting landing, species scale, and habitat flee modes', () => {
    const nextH = smoothBugHeading(0, Math.PI, 4, 0.1)
    expect(Math.abs(nextH)).toBeLessThan(Math.PI)
    expect(Math.abs(nextH)).toBeGreaterThan(0.1)

    const pos = { x: 1, y: 1.4, z: 1 }
    const home = { x: 0, y: 1, z: 0 }
    expect(stepSmoothLanding(pos, home, 1.0, 0.1)).toBe(false)
    expect(Math.hypot(pos.x - home.x, pos.z - home.z)).toBeLessThan(Math.hypot(1, 1))

    expect(bugScaleForSpecies(1, 6)).toBeGreaterThan(bugScaleForSpecies(1, 1))
    expect(bugFleeModeForPlace('rocks', false)).toBe('hide')
    expect(bugFleeModeForPlace('water', false)).toBe('dart')
    expect(bugFleeModeForPlace('water', true)).toBe('takeoff')
    expect(bugFleeModeForPlace('flowers', true)).toBe('takeoff')
    expect(bugFleeModeForPlace('ground', false)).toBe('skitter')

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
    expect(DRAGONFLY.wingRate).toBeGreaterThan(BUTTERFLY.wingRate * 4)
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

  it('gives a body more to do than move: gliding wings, a look around, breath, an inchworm stretch, a nose up into a hop', () => {
    const samples = <T>(f: (t: number) => T) => Array.from({ length: 2000 }, (_, i) => f(i * 0.01))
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

    // at rest it breathes: a little taller, a little lower; on the move it does not
    const breather = gait({ ...BEETLE, breath: 0.04 })
    const heights = samples((t) => computeBugPosture('ground', false, 0, 'flutter', breather, false, t).squash)
    expect(Math.max(...heights)).toBeCloseTo(1.04, 2)
    expect(Math.min(...heights)).toBeCloseTo(0.96, 2)
    expect(computeBugPosture('ground', false, 0, 'flutter', breather, true, 0.4).squash).toBe(1)

    // a creeper stretches out and draws up as it goes, and lies still when it stops
    const creeper = gait({ speed: 0.3, stretch: 0.1 })
    const lengths = samples((t) => computeBugPosture('ground', false, 0, 'flutter', creeper, true, t).stretch)
    expect(Math.max(...lengths)).toBeCloseTo(1.1, 2)
    expect(Math.min(...lengths)).toBeCloseTo(0.9, 2)
    expect(computeBugPosture('ground', false, 0, 'flutter', creeper, false, 0.4).stretch).toBe(1)

    // a hopper noses up as it leaves the ground and down as it comes in; not hopping, it is level
    const hopper = gait({ speed: 5, hop: 0.4, hopPitch: 0.5 })
    const out = { pitch: 0, roll: 0, bobY: 0, wingAmp: 0, yaw: 0, squash: 1, stretch: 1 }
    expect(computeBugPosture('ground', false, 0, 'flutter', hopper, true, 0, out, 0.1).pitch).toBeGreaterThan(0.3)
    expect(computeBugPosture('ground', false, 0, 'flutter', hopper, true, 0, out, 0.5).pitch).toBeCloseTo(0)
    expect(computeBugPosture('ground', false, 0, 'flutter', hopper, true, 0, out, 0.9).pitch).toBeLessThan(-0.3)
    expect(computeBugPosture('ground', false, 0, 'flutter', hopper, false, 0, out).pitch).toBe(0)
  })

  it('tells the gait from the species or its wings, pauses within the gait, eases a dart and arcs a hop', () => {
    expect(bugGaitFor('dragonfly', 'buzz', true)).toBe('dragonfly')
    expect(bugGaitFor(undefined, 'buzz', true)).toBe('bee')
    expect(bugGaitFor(undefined, 'flutter', true)).toBe('butterfly')
    expect(bugGaitFor(undefined, 'flutter', false)).toBe('beetle')

    expect(bugPause(DRAGONFLY, 0)).toBe(DRAGONFLY.pauseMin)
    expect(bugPause(DRAGONFLY, 0.999)).toBeLessThan(DRAGONFLY.pauseMax)
    expect(bugPause(BUTTERFLY, 0.7)).toBe(0)

    // slow off the mark, full speed mid-way, slow again on arrival, never below the floor
    expect(easeBugSpeed(3, 0.05, 0.7, 0.25, 0.12)).toBeCloseTo(0.2)
    expect(easeBugSpeed(3, 1, 0.7, 0.25, 0.12)).toBe(1)
    expect(easeBugSpeed(0.35, 1, 0.7, 0.25, 0.12)).toBeCloseTo(0.5)
    expect(easeBugSpeed(0, 0, 0.7, 0.25, 0.12)).toBe(0.12)
    expect(easeBugSpeed(0.01, 1, 0, 0, 0.12)).toBe(1)

    expect(bugHopHeight(2, 2, 0.4)).toBe(0)
    expect(bugHopHeight(1, 2, 0.4)).toBeCloseTo(0.4)
    expect(bugHopHeight(0, 2, 0.4)).toBe(0)
    expect(bugHopHeight(1, 2, 0)).toBe(0)
    expect(bugHopHeight(0, 0, 0.4)).toBe(0)
  })
})
