import { describe, expect, it } from 'vitest'
import { boatAt, boatWake, departAt, progress, quarterFacing, shotAt, type ShotKey } from '../../../src/plugins/onboarding/arrival'
import { disembarkAt, disembarkSeconds, oarPoint, oarSwing, type Disembark, type Step } from '../../../src/plugins/onboarding/ashore'
import { findLanding, pierCells, pierPoint, type Cell } from '../../../src/plugins/onboarding/landing'

/** A map from rows of text: `.` sea, `s` sand, `#` other land. */
function island(rows: string[]) {
  return {
    sizeX: rows[0]!.length,
    sizeZ: rows.length,
    cell: (x: number, z: number): Cell => {
      const c = rows[z]![x]
      return c === '.' ? 'sea' : c === 's' ? 'sand' : 'other'
    },
  }
}

describe('landing', () => {
  const map = island([
    '..............',
    '..............',
    '..ssssss......',
    '..s####s......',
    '..s####s......',
    '..ssssss......',
    '..............',
    '..............',
  ])

  it('finds a beach with open sea for the pier and the boat, near the point asked', () => {
    const l = findLanding(map, { length: 3, clear: 2, near: { x: 7, z: 3 } })
    expect(l).not.toBeNull()
    // the east beach, going out east (the only side with 3 + 2 cells of sea)
    expect(l!.dx).toBe(1)
    expect(l!.dz).toBe(0)
    expect(l!.x).toBe(7)
    for (const c of pierCells(l!)) expect(map.cell(c.x, c.z)).toBe('sea')
    expect(pierCells(l!)).toHaveLength(6)
  })

  it('chooses another beach if the closest one does not have a route inland', () => {
    const l = findLanding(map, { length: 3, clear: 2, near: { x: 7, z: 3 }, accept: ({ x }) => x < 7 })
    expect(l).not.toBeNull()
    expect(l!.x).toBeLessThan(7)
  })

  it('outside the island is open sea; too little room is no landing', () => {
    const l = findLanding(map, { length: 3, clear: 20, near: { x: 2, z: 2 } })
    expect(l).not.toBeNull() // the sea goes on past the map
    expect(findLanding(island(['sss', 'sss', 'sss']), { length: 2, clear: 2, near: { x: 1, z: 1 } })).toBeNull()
  })

  it('the pier middle line runs between its two lanes', () => {
    const l = { x: 7, z: 3, dx: 1, dz: 0, length: 3 }
    expect(pierPoint(l, 0)).toEqual({ x: 7.5, z: 4 })
    expect(pierPoint(l, 3)).toEqual({ x: 10.5, z: 4 })
    const w = { x: 2, z: 3, dx: -1, dz: 0, length: 2 }
    // going west, the second lane is on the other side
    expect(pierCells(w).filter((c) => c.lane === 1)[0]!.z).toBe(2)
    expect(pierPoint(w, 1)).toEqual({ x: 1.5, z: 3 })
  })
})

describe('arrival', () => {
  const ride = { from: { x: 40, z: 0 }, to: { x: 10, z: 0 }, sway: 3 }

  it('spaces the wake by traveled distance and follows the actual direction of movement', () => {
    function collect(steps: number[]) {
      const wake: number[][] = []
      const trail = boatWake((x, z, heading, speed) => wake.push([x, z, heading, speed]))
      let x = 0
      trail.advance({ x, z: 3, heading: 0 }, 0, 0.5)
      for (const step of steps) {
        x += step
        trail.advance({ x, z: 3, heading: 0 }, step / 2, 0.5)
      }
      return wake
    }
    const want = [0.5, 1, 1.5, 2].map((x) => [x, 3, Math.PI / 2, 2])
    expect(collect(Array.from({ length: 16 }, () => 0.125))).toEqual(want)
    expect(collect([0.25, 0.5, 0.75, 0.5])).toEqual(want)
  })

  it('leaves a weakening trail on approach and no trail from a stationary turn or a reset', () => {
    const wake: number[][] = []
    const trail = boatWake((x, _z, _heading, speed) => wake.push([x, speed]))
    trail.advance({ x: 0, z: 0, heading: 0 }, 0, 0.5)
    trail.advance({ x: 0.5, z: 0, heading: 0 }, 0.25, 0.5)
    trail.advance({ x: 1, z: 0, heading: 0 }, 1, 0.5)
    trail.advance({ x: 1, z: 0, heading: Math.PI }, 0.25, 0.5)
    trail.reset()
    trail.advance({ x: 24, z: 0, heading: Math.PI }, 0.25, 0.5)
    expect(wake).toEqual([
      [0.5, 2],
      [1, 0.5],
    ])
  })

  it('the boat starts out at sea already moving and stops at the pier', () => {
    expect(progress(0)).toBe(0)
    expect(progress(1)).toBe(1)
    expect(progress(0.1)).toBeGreaterThan(0.15) // moving from the start
    expect(progress(1) - progress(0.98)).toBeLessThan(0.001) // gently to a stop
    const pose = { x: 0, z: 0, heading: 0 }
    boatAt(ride, 0, pose)
    expect(pose.x).toBeCloseTo(40)
    expect(pose.z).toBeCloseTo(0)
    boatAt(ride, 1, pose)
    expect(pose.x).toBeCloseTo(10)
    expect(pose.z).toBeCloseTo(0)
    // at the end the bow points along the way in (towards -x)
    expect(pose.heading).toBeCloseTo(-Math.PI / 2, 1)
  })

  it('the boat swings to the side on the way', () => {
    const pose = { x: 0, z: 0, heading: 0 }
    let most = 0
    for (let u = 0; u <= 1; u += 0.05) most = Math.max(most, Math.abs(boatAt(ride, u, pose).z))
    expect(most).toBeGreaterThan(0.5)
    expect(most).toBeLessThanOrEqual(3)
  })

  it('leaving, the boat turns round first and then rows off faster and faster', () => {
    const out = { from: { x: 10, z: 0 }, to: { x: 40, z: 0 }, sway: 0 }
    const pose = { x: 0, z: 0, heading: 0 }
    departAt(out, 0, 0.2, pose)
    expect(pose.x).toBe(10)
    expect(Math.cos(pose.heading - -Math.PI / 2)).toBeCloseTo(1) // still facing the shore (-x)
    departAt(out, 0.2, 0.2, pose)
    expect(Math.cos(pose.heading - Math.PI / 2)).toBeCloseTo(1) // turned to the sea (+x)
    expect(pose.x).toBe(10)
    const early = departAt(out, 0.4, 0.2, pose).x - 10
    const late = 40 - departAt(out, 0.8, 0.2, pose).x
    expect(early).toBeLessThan(late) // slow off the mark
    expect(departAt(out, 1, 0.2, pose).x).toBe(40)
  })

  it('the shot eases between keys and ends on the usual view', () => {
    const keys: ShotKey[] = [
      { at: 0, yaw: 40, pitch: 12, zoom: 0.5, focus: 0.2 },
      { at: 0.5, yaw: 20, pitch: 6, zoom: 0.8, focus: 1 },
      { at: 1, yaw: 0, pitch: 0, zoom: 1, focus: 1 },
    ]
    const s = { yaw: 0, pitch: 0, zoom: 0, focus: 0 }
    expect(shotAt(keys, 0, s)).toEqual({ yaw: 40, pitch: 12, zoom: 0.5, focus: 0.2 })
    expect(shotAt(keys, 0.25, s).yaw).toBeCloseTo(30)
    expect(shotAt(keys, 0.25, s).zoom).toBeCloseTo(Math.sqrt(0.4)) // halfway on a log scale
    expect(shotAt(keys, 1, s)).toEqual({ yaw: 0, pitch: 0, zoom: 1, focus: 1 })
    expect(shotAt(keys, 2, s).zoom).toBe(1)
  })

  it('the view at the end looks the way the boat came in', () => {
    // the camera at yaw 45 + 90q looks along -(sin, cos) of it
    for (const q of [0, 1, 2, 3]) {
      const yaw = ((45 + q * 90) * Math.PI) / 180
      expect(quarterFacing(Math.atan2(-Math.sin(yaw), -Math.cos(yaw)))).toBe(q)
    }
  })
})

describe('out of the boat', () => {
  const d: Disembark = {
    seat: { x: 0, y: 0.2, z: 0 },
    way: [
      { x: 0, y: 0.4, z: 0.2 },
      { x: 0, y: 0.75, z: 0.6 },
      { x: 0, y: 1, z: 1.8 },
    ],
    rise: 0.6,
    pace: 1.5,
    lift: 0.14,
  }
  /** A step to be filled in: each test its own. */
  const fresh = (): Step => ({ x: 0, y: 0, z: 0, walking: false, done: false })

  it('gets up from the seat first, then walks, and ends standing on the pier', () => {
    const step = fresh()
    expect(disembarkAt(d, 0, step)).toMatchObject({ y: 0.2, z: 0, walking: false, done: false })
    expect(disembarkAt(d, 0.3, step).walking).toBe(false)
    expect(step.y).toBeGreaterThan(0.2)
    expect(step.y).toBeLessThan(0.4)
    expect(disembarkAt(d, 0.7, step).walking).toBe(true)
    const all = disembarkSeconds(d)
    expect(all).toBeCloseTo(0.6 + (0.4 + 1.2) / 1.5)
    expect(disembarkAt(d, all + 0.01, step)).toEqual({ x: 0, y: 1, z: 1.8, walking: false, done: true })
  })

  it('never goes back, never jumps, and lifts the feet over each step', () => {
    let last = disembarkAt(d, 0, fresh())
    let high = 0
    for (let t = 0.02; t <= disembarkSeconds(d); t += 0.02) {
      const now = disembarkAt(d, t, fresh())
      expect(now.z).toBeGreaterThanOrEqual(last.z - 1e-9)
      expect(Math.hypot(now.z - last.z, now.y - last.y)).toBeLessThan(0.08)
      high = Math.max(high, now.y)
      last = now
    }
    // over the pier's edge, not through it
    expect(high).toBeGreaterThan(1)
  })
})

describe('the oars', () => {
  it('the blade goes the other way from the hand, as far on either side, and no wider than it may', () => {
    // hands towards the stern of the rowlock: the blades towards the bow (yaw of the +x oar negative)
    expect(oarSwing(-0.5, -0.8, 1, 0.6, 0.7)).toBeCloseTo(-Math.asin(0.5))
    expect(oarSwing(-0.5, -0.8, -1, 0.6, 0.7)).toBeCloseTo(Math.asin(0.5))
    expect(oarSwing(-0.5, -0.5, 1, 0.6, 0.7)).toBeCloseTo(0)
    expect(oarSwing(-0.5, 0.4, 1, 0.6, 0.7)).toBeCloseTo(0.7)
    expect(oarSwing(-0.5, -3, -1, 0.6, 0.7)).toBeCloseTo(0.7)
  })

  it('a blade is outboard of its rowlock and lower when the oar is tipped down', () => {
    const lock = { x: 0.78, y: 0.8, z: -0.5 }
    const at = { x: 0, y: 0, z: 0 }
    for (const side of [1, -1]) {
      const l = { ...lock, x: side * lock.x }
      const yaw = oarSwing(l.z, -0.8, side, 0.6, 0.7)
      oarPoint(l, { yaw, pitch: -0.5 }, side, 1.35, at)
      expect(at.x * side).toBeGreaterThan(l.x * side)
      expect(at.y).toBeLessThan(l.y)
      expect(at.z).toBeGreaterThan(l.z)
      expect(oarPoint(l, { yaw, pitch: 0.1 }, side, 1.35, at).y).toBeGreaterThan(l.y)
    }
  })
})
