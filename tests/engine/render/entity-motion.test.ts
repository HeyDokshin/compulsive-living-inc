import { describe, expect, it } from 'vitest'
import { EntityMotion } from '../../../src/engine/render/EntityMotion'
import { EntityOffsets } from '../../../src/engine/render/EntityOffsets'
import type { Entity, Transform } from '../../../src/engine/types'

const TICK = 1 / 20

/** Draws `seconds` at `hz`: `tick` moves by ticks, `frame` before every frame. Returns what was drawn. */
function draw(hz: number, seconds: number, t: Transform, move: { tick?: (t: Transform, dt: number) => void; frame?: (t: Transform, dt: number) => void }) {
  const motion = new EntityMotion()
  motion.turnTime = 0.1
  const e: Entity = { transform: t }
  const out: Array<{ x: number; yaw: number }> = []
  const dt = 1 / hz
  let left = 0
  let tick = 0
  for (let i = 0; i < seconds * hz; i++) {
    left += dt
    while (left >= TICK - 1e-9) {
      left -= TICK
      motion.remember(e, t)
      move.tick?.(t, TICK)
      tick++
    }
    move.frame?.(t, dt)
    motion.begin(Math.max(0, left / TICK), tick, dt)
    motion.place(e, t)
    out.push({ x: motion.x, yaw: motion.yaw })
  }
  return out
}
const steps = (rows: Array<{ x: number }>) => rows.slice(1).map((r, i) => r.x - rows[i]!.x)
const at = (x = 0): Transform => ({ x, y: 0, z: 0, rotY: 0 })

describe('where things are drawn between ticks', () => {
  it.each([60, 90, 120, 144])('goes evenly at %i frames a second when it is moved by ticks', (hz) => {
    const s = steps(draw(hz, 1, at(), { tick: (t, dt) => void (t.x += 2 * dt) })).slice(8)
    for (const d of s) expect(d * hz).toBeCloseTo(2, 4)
  })

  it.each([60, 120])('goes evenly at %i frames a second when it is moved every frame', (hz) => {
    // mixed with where the tick found it, it surged between 0.8 and 2.4 of its speed twenty times a second
    const s = steps(draw(hz, 1, at(), { frame: (t, dt) => void (t.x += 1.5 * dt) })).slice(8)
    for (const d of s) expect(d * hz).toBeCloseTo(1.5, 4)
  })

  it('is simply there when it is put elsewhere, and does not turn round on arrival', () => {
    let once = false
    const rows = draw(120, 1, at(), {
      tick: (t) => {
        if (once) return
        once = true
        t.x = 12
        t.rotY = 2
      },
    })
    for (const r of rows) expect([0, 12]).toContain(r.x)
    for (const r of rows) expect([0, 2]).toContain(r.yaw)
  })

  it('turns the short way, softly at both ends, and never past where it looks', () => {
    const t = at()
    t.rotY = 3
    let n = 0
    const rows = draw(120, 1.2, t, { tick: (t) => void (n++ === 2 && (t.rotY = -3)) })
    const yaw = rows.map((r) => r.yaw)
    // from 3 to −3 is 0.28 on, not 6 back
    for (const y of yaw) expect(y).toBeGreaterThanOrEqual(3 - 1e-6)
    expect(Math.sin(yaw.at(-1)!)).toBeCloseTo(Math.sin(-3), 3)
    for (let i = 1; i < yaw.length; i++) expect(yaw[i]! - yaw[i - 1]!).toBeGreaterThanOrEqual(-1e-6)
    // no jerk: the first frame of it is a small part of the fastest
    const v = yaw.slice(1).map((y, i) => y - yaw[i]!)
    expect(v.find((d) => d > 1e-6)!).toBeLessThan(Math.max(...v) * 0.5)
  })

  it('says the same when asked twice in a frame', () => {
    const m = new EntityMotion()
    m.turnTime = 0.1
    const t = at()
    const e: Entity = { transform: t }
    m.begin(0, 0, 1 / 60)
    m.place(e, t)
    t.rotY = 1
    m.begin(0.5, 0, 1 / 60)
    m.place(e, t)
    const yaw = m.yaw
    m.place(e, t)
    expect(m.yaw).toBe(yaw)
  })
})

describe('things drawn away from their place', () => {
  const e: Entity = {}
  it('is where a frame put it, from the first frame on', () => {
    const o = new EntityOffsets()
    o.set(e, 3, 2, 1, 0.5)
    expect(o.read(e, 0.1)).toBe(true)
    expect([o.x, o.y, o.z, o.roll, o.tall]).toEqual([3, 2, 1, 0.5, 1])
    o.set(e, null)
    expect(o.read(e, 0.1)).toBe(false)
  })

  it('is mixed between ticks when a tick put it, all the way home', () => {
    const o = new EntityOffsets()
    o.tickBegins()
    o.set(e, -1)
    o.tickEnds()
    o.read(e, 0.5)
    expect(o.x).toBe(-0.5)
    o.tickBegins()
    o.set(e, null)
    o.tickEnds()
    expect(o.read(e, 0.25)).toBe(true)
    expect(o.x).toBe(-0.75)
    o.tickBegins()
    o.tickEnds()
    expect(o.has(e)).toBe(false)
  })
})
