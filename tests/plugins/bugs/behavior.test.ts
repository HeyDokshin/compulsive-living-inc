import { describe, expect, it } from 'vitest'
import {
  bugFleeMode,
  bugGaitFor,
  bugPause,
  bugScaleForSpecies,
  easeBugSpeed,
  fadeOff,
  flyTo,
  hopAir,
  hopArc,
  lookAbout,
  shouldScareBug,
  smoothBugHeading,
  walkTo,
  wingsAloft,
  wingsAtRest,
  type Flier,
} from '../../../src/plugins/bugs/behavior'
import { Config } from '../../../src/plugins/bugs/config'

const { gaits } = Config.parse({})
const samples = <T>(f: (t: number) => T) => Array.from({ length: 2000 }, (_, i) => f(i * 0.01))

describe('how insects go (HEY-118)', () => {
  it('a running step scares a bug within its radius, a walking one only from close by, a sneaking one never', () => {
    const opts = { runRadius: 2, walkRadius: 0.45 }
    expect(shouldScareBug(5, 5, 6.5, 5, 'run', opts, 0)).toBe(true)
    expect(shouldScareBug(5, 5, 5.4, 5, 'walk', opts, 0)).toBe(true)
    expect(shouldScareBug(5, 5, 5.5, 5, 'walk', opts, 0)).toBe(false)
    expect(shouldScareBug(5, 5, 5.1, 5, 'sneak', opts, 0)).toBe(false)
    expect(shouldScareBug(5, 5, 5.1, 5, undefined, opts, 0)).toBe(false)
    expect(shouldScareBug(5, 5, 5.1, 5, 'run', opts, 0.3)).toBe(false)
  })

  it('turns towards a new heading by its turn rate, gently at the end', () => {
    expect(Math.abs(smoothBugHeading(0, Math.PI, 4, 0.1))).toBeCloseTo(0.4)
    expect(smoothBugHeading(0, 0.1, 4, 0.1)).toBeGreaterThan(0.05)
    expect(smoothBugHeading(0, 0.1, 4, 0.1)).toBeLessThanOrEqual(0.1)
  })

  it('is drawn larger for a larger species', () => {
    expect(bugScaleForSpecies(1, 6)).toBeGreaterThan(bugScaleForSpecies(1, 1))
  })

  it('flees by what it can do: only what has wings flies', () => {
    const can = { winged: false, curls: false, hops: false, rows: false }
    expect(bugFleeMode(can)).toBe('run')
    expect(bugFleeMode({ ...can, winged: true })).toBe('fly')
    expect(bugFleeMode({ ...can, hops: true })).toBe('hop')
    expect(bugFleeMode({ ...can, rows: true })).toBe('row')
    expect(bugFleeMode({ ...can, curls: true })).toBe('curl')
  })

  it('walks only where it looks, picks up speed and stops softly', () => {
    for (const [a, b] of [
      [1, 0.2],
      [-0.4, -0.6],
      [0.02, 1],
    ] as const) {
      const w = { a: 0, b: 0, heading: 0, v: 0 }
      let last = 0
      let left = 1
      for (let i = 0; i < 900 && left > 0.015; i++) {
        const was = { ...w }
        left = walkTo(w, a, b, 0.4, 3.4, 1.1, 0.25, 1 / 60)
        const [da, db] = [w.a - was.a, w.b - was.b]
        const aside = Math.abs(da * Math.cos(w.heading) - db * Math.sin(w.heading))
        expect(aside, 'no sideways slide').toBeLessThan(1e-9)
        expect(Math.abs(w.v - last), 'no jerk').toBeLessThanOrEqual(0.4 / 0.25 / 60 + 1e-9)
        last = w.v
      }
      expect(left, 'it gets there').toBeLessThanOrEqual(0.015)
      expect(last, 'slowly at the end').toBeLessThan(0.2)
    }
  })

  const flight = (wander: number) => {
    const f: Flier = { x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, heading: 0, turning: 0 }
    let [far, off, left] = [0, 0, 3]
    let t = 0
    for (; t < 20 && left > 0.12; t += 1 / 60) {
      const was = [f.x, f.z] as const
      left = flyTo(f, 0, 1.2, 3, 0.9, wander, t, 1 / 60)
      far += Math.hypot(f.x - was[0], f.z - was[1])
      off = Math.max(off, Math.abs(f.x))
    }
    return { far, off, t, f }
  }

  it('a butterfly gets there by an uneven arc, a dragonfly straight', () => {
    const butterfly = flight(gaits.butterfly.wander)
    const dragonfly = flight(gaits.dragonfly.wander)
    expect(butterfly.t).toBeLessThan(12)
    expect(butterfly.off).toBeGreaterThan(0.12)
    expect(butterfly.far).toBeGreaterThan(dragonfly.far * 1.04)
    expect(dragonfly.off).toBeLessThan(1e-6)
  })

  it('beats: deep slow flaps, a fast shallow blur; now and then a glide; the downstroke is the quicker one', () => {
    const wings = samples((t) => wingsAloft('flutter', { ...gaits.butterfly, glide: 0 }, t * 9, t, false))
    const buzz = samples((t) => wingsAloft('buzz', gaits.dragonfly, t * 55, t, false))
    const span = (l: number[]) => Math.max(...l) - Math.min(...l)
    expect(span(wings)).toBeGreaterThan(span(buzz) * 2.5)
    const rising = wings.filter((v, i) => i > 0 && v > wings[i - 1]!).length
    expect(wings.length - rising).toBeGreaterThan(rising * 1.3)
    const still = (glide: number) => {
      const w = samples((t) => wingsAloft('flutter', { ...gaits.butterfly, glide }, t * 9, t, false))
      return w.filter((v, i) => i > 0 && Math.abs(v - w[i - 1]!) < 1e-4).length / w.length
    }
    expect(still(0.25)).toBeGreaterThan(0.1)
    expect(still(0)).toBeLessThan(0.02)
  })

  it('sitting, a butterfly opens its wings and closes them over its back; a bee folds them', () => {
    const w = samples((t) => wingsAtRest('flutter', gaits.butterfly, t))
    expect(Math.min(...w)).toBeLessThan(0.2)
    expect(Math.max(...w)).toBeGreaterThan(1.3)
    for (let i = 1; i < w.length; i++) expect(Math.abs(w[i]! - w[i - 1]!)).toBeLessThan(0.05)
    expect(wingsAtRest('buzz', gaits.bee, 3)).toBe(0)
  })

  it('looks about: holds one side, turns, holds the other', () => {
    const looks = samples(lookAbout)
    expect(Math.max(...looks)).toBeCloseTo(1, 1)
    expect(Math.min(...looks)).toBeCloseTo(-1, 1)
    expect(looks.filter((y) => Math.abs(y) > 0.8).length / looks.length).toBeGreaterThan(0.5)
  })

  it('tells the gait from the species or its wings', () => {
    expect(bugGaitFor('dragonfly', 'buzz', true)).toBe('dragonfly')
    expect(bugGaitFor(undefined, 'buzz', true)).toBe('bee')
    expect(bugGaitFor(undefined, 'flutter', true)).toBe('butterfly')
    expect(bugGaitFor(undefined, 'flutter', false)).toBe('beetle')
  })

  it('pauses within the gait', () => {
    expect(bugPause(gaits.dragonfly, 0)).toBe(gaits.dragonfly.pauseMin)
    expect(bugPause(gaits.dragonfly, 0.999)).toBeLessThan(gaits.dragonfly.pauseMax)
    expect(bugPause(gaits.butterfly, 0.7)).toBe(0)
  })

  it('eases a dart: slow off the mark, full speed mid-way, slow again on arrival, never below the floor', () => {
    expect(easeBugSpeed(3, 0.05, 0.7, 0.25, 0.12)).toBeCloseTo(0.2)
    expect(easeBugSpeed(3, 1, 0.7, 0.25, 0.12)).toBe(1)
    expect(easeBugSpeed(0.35, 1, 0.7, 0.25, 0.12)).toBeCloseTo(0.5)
    expect(easeBugSpeed(0, 0, 0.7, 0.25, 0.12)).toBe(0.12)
    expect(easeBugSpeed(0.01, 1, 0, 0, 0.12)).toBe(1)
  })

  it('hops in an arc, on its feet at both ends; flown off, it is small only at the end', () => {
    expect([hopArc(0), hopArc(0.5), hopArc(1)]).toEqual([0, 1, 0])
    expect([hopAir(0), hopAir(0.5), hopAir(1)]).toEqual([0, 1, 0])
    expect([fadeOff(0, 2), fadeOff(1.4, 2), fadeOff(2, 2)]).toEqual([1, 1, 0])
  })
})
