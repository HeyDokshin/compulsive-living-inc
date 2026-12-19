import { describe, expect, it } from 'vitest'
import { boatAt, departAt, progress, quarterFacing, shotAt, type ShotKey } from '../src/plugins/onboarding/arrival'
import { findLanding, pierCells, pierPoint, type Cell } from '../src/plugins/onboarding/landing'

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
