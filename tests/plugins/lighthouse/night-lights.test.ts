/** What the finale leaves on the tower (a garland), and what the night's scene asks of the beam. */
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { Festive, garland, hangFestive, strings } from '../../../src/plugins/lighthouse/festive'
import { Config } from '../../../src/plugins/lighthouse/config'
import { lightBeam } from '../../../src/plugins/lighthouse/light'
import { EVEN, sunlit } from '../../helpers/sunlit'

const cfg = Config.parse({})
const AT = { x: 10, y: 5, z: 10 }

function lights(on: { hung?: boolean; lit?: boolean; night?: boolean; warm?: boolean }) {
  const s = sunlit(on.night === false ? 12 : 23, EVEN)
  Object.assign(s.g.api, { onDispose: () => {} })
  const night = () => on.night !== false
  const beam = lightBeam(
    s.g.api as never,
    cfg,
    () => AT,
    night,
    () => !!on.warm,
  )
  hangFestive(s.g.api as never, cfg.festive, { where: () => (on.hung ? AT : null), lit: () => !!on.lit && night() })
  const run = (seconds: number) => {
    for (let i = 0; i < seconds * 20; i++) for (const id of ['light', 'festive']) s.systems[id]!({ dt: 0.05 })
  }
  const of = (name: string) => s.drawn.find((o) => o.name === name)
  return { beam, run, of, seen: (name: string) => !!of(name)?.visible, lamps: s.lamps }
}

describe('the garland', () => {
  it('is not there till it is hung', () => {
    const l = lights({ lit: true })
    l.run(3)
    expect(l.seen('lighthouse:garland') || l.seen('lighthouse:bulbs')).toBe(false)
    expect(l.lamps).toEqual([])
  })
  it('hangs unlit first', () => {
    const l = lights({ hung: true })
    l.run(3)
    expect(l.seen('lighthouse:garland')).toBe(true)
    expect(l.seen('lighthouse:bulbs')).toBe(false)
    expect(l.lamps).toEqual([])
  })
  it('shines at night, and by day only its flags are seen', () => {
    const night = lights({ hung: true, lit: true })
    night.run(3)
    expect(night.seen('lighthouse:bulbs')).toBe(true)
    expect(Math.max(...night.lamps)).toBeGreaterThan(0)
    const day = lights({ hung: true, lit: true, night: false })
    day.run(3)
    expect([day.seen('lighthouse:garland'), day.seen('lighthouse:bulbs')]).toEqual([true, false])
  })
  it('hangs outside the walls and over the door', () => {
    const f = Festive.parse(undefined)
    const all = strings(f).flat()
    for (const p of all) {
      // (the tower is 1.18 blocks out from its middle where it is thinnest)
      expect(Math.hypot(p.x, p.z)).toBeGreaterThan(1.18)
      expect(p.y).toBeGreaterThan(2)
      expect(p.y).toBeLessThan(cfg.lampHeight)
    }
    // the swags are tied to the rim of the gallery, which is this far out on each side of the tower
    const rim = strings(f)[0]!
    for (const [x, z, far] of [
      [0, 1, 1.29],
      [1, 0, 1.5],
      [0, -1, 1.69],
    ] as const) {
      const out = Math.max(...rim.map((p) => p.x * x + p.z * z))
      expect(out, `${x}, ${z}`).toBeGreaterThan(far)
      expect(out, `${x}, ${z}`).toBeLessThan(far + 0.12)
    }
    const g = garland(f)
    expect(g.bulbs.length / 3).toBeGreaterThan(20)
    expect([...g.position, ...g.color].every(Number.isFinite)).toBe(true)
  })
})

describe('the beam', () => {
  const heading = (l: ReturnType<typeof lights>) => new THREE.Vector3(1, 0, 0).applyEuler(l.of('lighthouse:light')!.rotation)

  it('goes out when asked, and comes back', () => {
    const l = lights({})
    l.run(4)
    expect(l.seen('lighthouse:light')).toBe(true)
    l.beam.out(true)
    l.run(6)
    expect(l.seen('lighthouse:light')).toBe(false)
    l.beam.out(false)
    l.run(4)
    expect(l.seen('lighthouse:light')).toBe(true)
  })
  it.each([
    [40, 10.5],
    [10.5, -30],
    [-20, 25],
  ])('is held over a place on the water (%d, %d), dipped to it, and turns on after', (x, z) => {
    const l = lights({})
    l.run(2)
    l.beam.hold({ x, z })
    l.run(8)
    const d = heading(l)
    const want = new THREE.Vector2(x - 10.5, z - 10.5).normalize()
    // (either of its two beams will do)
    const side = Math.sign(d.x * want.x + d.z * want.y)
    expect(new THREE.Vector2(d.x * side, d.z * side).normalize().dot(want)).toBeGreaterThan(0.999)
    expect(d.y * side).toBeLessThan(-0.1)
    l.run(1)
    expect(heading(l).distanceTo(d)).toBeLessThan(0.01)
    l.beam.hold(null)
    l.run(3)
    expect(heading(l).distanceTo(d)).toBeGreaterThan(0.2)
    expect(Math.abs(heading(l).y)).toBeLessThan(0.02)
  })
  it('is warmer once the night of the lighthouse has been', () => {
    const color = (warm: boolean) => {
      const l = lights({ warm })
      l.run(1)
      const c = ((l.of('lighthouse:light')!.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial).color
      return c.b / c.r
    }
    expect(color(true)).toBeLessThan(color(false))
  })
})
