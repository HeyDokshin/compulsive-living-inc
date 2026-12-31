/** The close-up of a talk with an artisan: from the front of the counter, their face to us. */
import { describe, expect, it } from 'vitest'
import JSON5 from 'json5'
import { shotFor } from '../../../src/plugins/cutscene/shot'
import { clearForeground, showAll } from '../../../src/plugins/workshops/foreground'
import { albumSchema, tradeSchema } from '../../../src/plugins/workshops/progress'
import { layout } from '../../../src/plugins/workshops/rooms'
import { faceToUs } from '../../../src/plugins/workshops/talk'
import { repoText } from '../../helpers/content'

const cfg = { most: 58, room: 0.8 }
const shot = (yaw: number) => {
  const s = { yaw, clip: 1 }
  faceToUs(s, cfg)
  return s
}

it('comes round from behind them to the nearer side of their face, and leaves a good view as it is', () => {
  expect(shot(100)).toEqual({ yaw: 58, clip: 1.8 })
  expect(shot(260)).toEqual({ yaw: 302, clip: 1.8 })
  expect(shot(40)).toEqual({ yaw: 40, clip: 1 })
  expect(shot(330)).toEqual({ yaw: 330, clip: 1 })
})

describe('no bench is cut through in the close-up, and no scraps of a pot hang over one', () => {
  const trades = tradeSchema.array().parse(JSON5.parse(repoText('content/workshops/workshops.trades.json5')))
  // (as `config` of the cutscene has them by default)
  const look = { zoom: 8.4, fit: 1.8, pitch: 12, focus: 0.72, aspect: 1.3, raise: 0.45, raiseLow: 0.24, steep: 0.45, clipMargin: 0.7 }
  const lens = { half: 12, spread: Math.tan((11 * Math.PI) / 180) }
  /** How far before what the shot looks at the point is. */
  const depth = (s: ReturnType<typeof shotFor>, x: number, y: number, z: number) => {
    const [yaw, pitch] = [(s.yaw * Math.PI) / 180, (s.pitch * Math.PI) / 180]
    return (x - s.x) * Math.sin(yaw) * Math.cos(pitch) + (z - s.z) * Math.cos(yaw) * Math.cos(pitch) + (y - s.y) * Math.sin(pitch)
  }
  /** As drawn: the top slab stands out past its cell (`rooms/walls.ts`). */
  const side = 0.5 + 0.01
  const corners = (x: number, z: number, from: number, to: number) =>
    [-side, side].flatMap((a) => [-side, side].flatMap((b) => [from, to].map((y) => [x + a, y, z + b] as const)))

  it.each(trades.map((b) => [b.id, b] as const))('%s', (_, trade) => {
    const benches = layout(trades, trade.id, albumSchema.parse({}))
      .filter((s) => !s.mentor && !s.tool && !s.prop)
      .map((s) => ({ x: s.x + 0.5, z: s.z + 0.5, thing: { visible: true } }))
    let hidden = 0
    // the mentor along the aisle, the player at every side of them there is room at
    for (const nx of [5.5, 7.5, 9.2])
      for (const [dx, dz] of [
        [1, 2],
        [-1, 2],
        [1.4, 0.8],
        [0, 2.4],
      ] as const)
        for (const viewYaw of [45, 300]) {
          const s = shotFor({ px: nx + dx, py: 8, pz: 5.12 + dz, nx, ny: 8, nz: 5.12, viewYaw, flip: false, turn: 0, aspect: 1.7, low: false, lens, cfg: look })
          faceToUs(s, cfg)
          const least = s.clip
          clearForeground(s, benches, 8)
          expect(s.clip).toBeGreaterThanOrEqual(least)
          for (const b of benches) {
            const cut = (from: number, to: number) => {
              const all = corners(b.x, b.z, from, to).map(([x, y, z]) => depth(s, x, y, z))
              return Math.min(...all) < s.clip - 1e-9 && Math.max(...all) > s.clip + 1e-9
            }
            expect(cut(8, 9), `the bench at ${b.x}, ${b.z}`).toBe(false)
            if (b.thing.visible) expect(cut(9, 10.5), `what is on it at ${b.x}, ${b.z}`).toBe(false)
            else hidden++
          }
          showAll(benches)
          expect(benches.every((b) => b.thing.visible)).toBe(true)
        }
    expect(hidden).toBeGreaterThan(0)
  })
})
