/** The camera in a room: a small one stands still in the picture, a big one is followed only as far as its walls. */
import { describe, expect, it } from 'vitest'
import { frameRoom, roomHalf, type FrameView, type RoomBounds } from '../../../src/engine/render/roomFrame'

const c = { edge: 0.25, safe: 0.62, crop: 0.15 }
const room = (w: number, d: number): RoomBounds => ({ x0: 100, z0: 200, x1: 100 + w, z1: 200 + d, y0: 9, y1: 12 })
const view = (zoom: number, yaw = 45, aspect = 1.68): FrameView => ({ viewYaw: yaw, viewPitch: 30, halfHeight: 12 / zoom, halfWidth: (12 / zoom) * aspect })
const look = (r: RoomBounds, v: FrameView, x: number, z: number) => {
  const out = { x: 0, y: 0, z: 0 }
  frameRoom(r, v, { x: r.x0 + x, y: r.y0 + 0.6, z: r.z0 + z }, c, out)
  return out
}
/** Where a point is in the picture: −1 … 1 across and up. */
const shown = (v: FrameView, f: { x: number; y: number; z: number }, x: number, y: number, z: number) => {
  const [s, k] = [Math.sin((v.viewYaw * Math.PI) / 180), Math.cos((v.viewYaw * Math.PI) / 180)]
  const [dx, dz] = [x - f.x, z - f.z]
  return { r: (dx * k - dz * s) / v.halfWidth, u: (-(dx * s + dz * k) * 0.5 + (y - f.y) * Math.cos(Math.PI / 6)) / v.halfHeight }
}

describe('a room in the picture', () => {
  it('stands still where it fits, wherever one walks in it and from every side', () => {
    const r = room(4.6, 4.6)
    for (const yaw of [45, 135, 225, 315]) {
      const v = view(3.8, yaw)
      const mid = look(r, v, 2.3, 2.3)
      expect([mid.x, mid.z]).toEqual([102.3, 202.3])
      for (const [x, z] of [
        [0.7, 0.7],
        [4, 0.7],
        [2.3, 4.2],
        [4, 4],
      ] as const)
        expect(look(r, v, x, z)).toEqual(mid)
    }
  })

  it('is followed in a big hall, and stops before the walls', () => {
    const r = room(30, 20)
    const v = view(3.6)
    const mid = look(r, v, 15, 10)
    expect([mid.x, mid.z]).toEqual([115, 210])
    const door = look(r, v, 15, 19.5)
    expect(door.z).toBeLessThan(200 + 19.5 - 2)
  })

  it('never loses the player: at every zoom, in every window, along every wall', () => {
    for (const [w, d] of [
      [4.6, 4.6],
      [8.6, 8.6],
      [14, 14],
      [30, 20],
    ] as const)
      for (const zoom of [1.8, 3.2, 4.6, 5.8])
        for (const aspect of [0.46, 1, 1.68, 2.4])
          for (const yaw of [45, 80, 135, 225, 315]) {
            const v = view(zoom, yaw, aspect)
            const r = room(w, d)
            for (let i = 0; i <= 8; i++)
              for (const [x, z] of [
                [(w * i) / 8, 0.6],
                [(w * i) / 8, d - 0.6],
                [0.6, (d * i) / 8],
                [w - 0.6, (d * i) / 8],
              ] as const) {
                const at = shown(v, look(r, v, x, z), r.x0 + x, r.y0 + 0.6, r.z0 + z)
                expect(Math.abs(at.r)).toBeLessThanOrEqual(c.safe + 1e-6)
                expect(Math.abs(at.u)).toBeLessThanOrEqual(c.safe + 1e-6)
              }
          }
  })

  it('moves without a jump as one walks', () => {
    const r = room(14, 14)
    const v = view(4.6)
    let was = look(r, v, 0.5, 13)
    for (let x = 0.5; x < 13.5; x += 0.05) {
      const now = look(r, v, x, 13)
      expect(Math.hypot(now.x - was.x, now.y - was.y, now.z - was.z)).toBeLessThan(0.16)
      was = now
    }
  })

  it('knows how far the camera stands for a room to fill the picture', () => {
    const v = { yaw: 45, pitch: 30, aspect: 1.68 }
    const half = roomHalf(room(6.6, 6.6), v, 0.8)
    // (whole across)
    expect(half * 1.68 * 2).toBeGreaterThanOrEqual(6.6 * Math.SQRT2 - 1e-6)
    expect(roomHalf(room(14, 14), v, 0.8)).toBeGreaterThan(half)
    // an upright phone sees it whole from further off
    expect(roomHalf(room(6.6, 6.6), { ...v, aspect: 0.5 }, 0.8)).toBeGreaterThan(half)
  })
})
