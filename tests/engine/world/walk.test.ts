import { describe, expect, it } from 'vitest'
import { searchPath } from '../../../src/engine/world/land/search'
import { Walking, type WalkGround } from '../../../src/engine/world/land/walk'
import { onLand } from '../../../src/engine/world/land/contour'
import { NO_GROUND } from '../../../src/engine/world/siteRules'

const rules = { radius: 0.3, step: 1, drop: 1 }

/** Ground by column (default 1; NO_GROUND: water), and things by column (0 a whole cell, > 0 round). */
function land(tops: Record<string, number>, things: Record<string, number> = {}, base = 1): WalkGround {
  return { top: (x, z) => tops[`${x},${z}`] ?? base, thing: (x, z) => things[`${x},${z}`] ?? -1 }
}
const go = (w: Walking, x: number, z: number, dx: number, dz: number, ticks: number) => {
  const b = { x, y: 1, z }
  b.y = w.floorAt(x, z)
  for (let i = 0; i < ticks; i++) {
    w.move(b, dx, dz)
    b.y = w.floorAt(b.x, b.z)
  }
  return b
}

describe('walking on the land', () => {
  it('goes freely on open ground, up and down a step', () => {
    const w = new Walking(land({ '3,0': 2, '4,0': 2 }), rules)
    expect(go(w, 0.5, 0.5, 0.1, 0, 20).x).toBeCloseTo(2.5)
    const up = go(w, 0.5, 0.5, 0.1, 0, 35)
    expect(up).toMatchObject({ y: 2 })
    expect(go(w, 0.5, 0.5, 0.1, 0, 60).y).toBe(1)
  })

  it('stops at a high wall, a high ledge and the water, a body away', () => {
    const wall = new Walking(land(Object.fromEntries([-2, -1, 0, 1, 2].map((z) => [`3,${z}`, 3]))), rules)
    expect(go(wall, 0.5, 0.5, 0.1, 0, 60).x).toBeCloseTo(2.7, 1)
    const ledge = new Walking({ top: (x) => (x < 3 ? 4 : 1), thing: () => -1 }, rules)
    expect(go(ledge, 0.5, 0.5, 0.1, 0, 60).x).toBeCloseTo(2.7, 1)
    const shore = new Walking({ top: (x) => (x < 3 ? 1 : NO_GROUND), thing: () => -1 }, rules)
    expect(go(shore, 0.5, 0.5, 0.1, 0, 60).x).toBeCloseTo(2.7, 1)
  })

  it('slides along a wall and round its corners without a hitch', () => {
    const w = new Walking(land({ '1,0': 5, '1,1': 5, '1,2': 5, '1,3': 5 }), rules)
    const b = go(w, 0.5, 0.5, 0.06, 0.06, 80)
    expect(b.z).toBeGreaterThan(4.5)
    expect(b.x).toBeGreaterThan(1.5) // past its end, on the way it wanted
  })

  it('slides past a row of things and round a trunk', () => {
    const row = new Walking(land({}, { '1,0': 0, '1,1': 0, '1,2': 0 }), rules)
    const b = go(row, 0.5, 0.2, 0.05, 0.05, 40)
    expect(b.x).toBeCloseTo(0.7, 1)
    expect(b.z).toBeCloseTo(2.2, 1)
    const trunk = new Walking(land({}, { '2,0': 0.25 }), rules)
    expect(go(trunk, 0.5, 0.6, 0.1, 0, 40).x).toBeGreaterThan(3)
  })

  it('is let out of what it stands in', () => {
    const w = new Walking(land({}, { '2,2': 0 }), rules)
    const b = { x: 2.5, y: 1, z: 2.4 }
    expect(w.inside(b.x, b.z)).toBeGreaterThan(0.3)
    expect(w.clear(b, 2.5, 0.2)).toBe(true)
    expect(w.inside(b.x, b.z)).toBeLessThanOrEqual(0)
    const house = new Walking({ top: () => 1, thing: (x, z) => (Math.abs(x) < 5 && Math.abs(z) < 5 ? 0 : -1) }, rules)
    const deep = { x: 0.2, y: 1, z: 0.5 }
    expect(house.clear(deep, 2.5, 0.2)).toBe(false)
    expect(house.rescue(deep, 20, () => true)).toBe(true)
    expect(Math.max(Math.abs(deep.x - 0.5), Math.abs(deep.z - 0.5))).toBe(5)
    expect(house.rescue({ x: 0.5, y: 1, z: 0.5 }, 3, () => true)).toBe(false)
  })

  it('sees what it can walk to in a straight line', () => {
    const w = new Walking(land({ '3,0': 4, '3,1': 4, '3,2': 4 }), rules)
    expect(w.straight(0.5, 5.5, 7.5, 5.5)).toBe(true)
    expect(w.straight(0.5, 1.5, 6.5, 1.5)).toBe(false)
    expect(w.straight(2.5, 3.6, 4.5, 2.95)).toBe(false) // would scrape the wall's end
  })
})

describe('on any island', () => {
  const rnd = (seed: number) => () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let seed = 1; seed <= 12; seed++) {
    it(`a body stays within the drawn ground and never gets stuck (${seed})`, () => {
      const r = rnd(seed * 7919)
      const N = 18
      const tops = Array.from({ length: N * N }, () => (r() < 0.22 ? (r() < 0.5 ? 4 : NO_GROUND) : r() < 0.15 ? 3 : 2))
      const things = Array.from({ length: N * N }, () => (r() < 0.06 ? (r() < 0.5 ? 0 : 0.28) : -1))
      const ground: WalkGround = {
        top: (x, z) => (x < 0 || z < 0 || x >= N || z >= N ? NO_GROUND : tops[x + z * N]!),
        thing: (x, z) => (x < 0 || z < 0 || x >= N || z >= N ? -1 : things[x + z * N]!),
      }
      const w = new Walking(ground, rules)
      for (let n = 0; n < 10; n++) {
        let x = 0
        let z = 0
        do {
          x = Math.floor(r() * N)
          z = Math.floor(r() * N)
        } while (w.stand(x, z) === NO_GROUND)
        const b = { x: x + 0.5, y: ground.top(x, z), z: z + 0.5 }
        for (let k = 0; k < 40; k++) {
          const a = r() * Math.PI * 2
          for (let i = 0; i < 12; i++) {
            const y = ground.top(Math.floor(b.x), Math.floor(b.z))
            w.move(b, Math.cos(a) * 0.09, Math.sin(a) * 0.09)
            const now = ground.top(Math.floor(b.x), Math.floor(b.z))
            expect(now).not.toBe(NO_GROUND)
            expect(Math.abs(now - y)).toBeLessThanOrEqual(1)
            expect(w.inside(b.x, b.z)).toBeLessThan(0.1)
            // on the land as it is drawn, not past its edge
            expect(onLand((cx, cz) => ground.top(cx, cz) >= 2, b.x, b.z)).toBe(true)
          }
          // wherever it ended up, some way leads on
          let most = 0
          for (let d = 0; d < 16; d++) {
            const t = { ...b }
            for (let i = 0; i < 4; i++) w.move(t, Math.cos((d / 8) * Math.PI) * 0.08, Math.sin((d / 8) * Math.PI) * 0.08)
            most = Math.max(most, Math.hypot(t.x - b.x, t.z - b.z))
          }
          expect(most).toBeGreaterThan(0.1)
        }
      }
    })

    it(`every path found can be walked (${seed})`, () => {
      const r = rnd(seed * 104729)
      const N = 24
      const tops = Array.from({ length: N * N }, () => (r() < 0.2 ? 4 : r() < 0.2 ? 3 : 2))
      const things = Array.from({ length: N * N }, () => (r() < 0.06 ? (r() < 0.5 ? 0 : 0.28) : -1))
      const ground: WalkGround = {
        top: (x, z) => (x < 0 || z < 0 || x >= N || z >= N ? NO_GROUND : tops[x + z * N]!),
        thing: (x, z) => (x < 0 || z < 0 || x >= N || z >= N ? -1 : things[x + z * N]!),
      }
      const w = new Walking(ground, rules)
      let walked = 0
      for (let n = 0; n < 12; n++) {
        const a = { x: Math.floor(r() * N), z: Math.floor(r() * N) }
        const t = { x: Math.floor(r() * N), z: Math.floor(r() * N) }
        if (w.stand(a.x, a.z) === NO_GROUND) continue
        const path = searchPath(a, { stand: (x, z) => w.stand(x, z), step: 1, drop: 1, isGoal: (x, z) => x === t.x && z === t.z, target: t })
        if (!path) continue
        const b = { x: a.x + 0.5, y: 0, z: a.z + 0.5 }
        for (const c of path) {
          let left = 40
          while (Math.hypot(c.x + 0.5 - b.x, c.z + 0.5 - b.z) > 0.12 && left-- > 0) {
            const d = Math.hypot(c.x + 0.5 - b.x, c.z + 0.5 - b.z)
            w.move(b, ((c.x + 0.5 - b.x) / d) * Math.min(d, 0.08), ((c.z + 0.5 - b.z) / d) * Math.min(d, 0.08))
          }
          expect(left).toBeGreaterThan(0)
        }
        if (path.length > 0) walked++
      }
      // (a search that finds nothing would pass all of the above)
      expect(walked).toBeGreaterThan(0)
    })
  }
})

describe('the way over the land', () => {
  const open = { step: 1, drop: 1, target: { x: 6, z: 1 }, isGoal: (x: number, z: number) => x === 6 && z === 1 }
  it('goes round a wall, or as near as it can', () => {
    const wall = (x: number, z: number) => (x < 0 || z < 0 || x > 7 || z > 7 || (x === 3 && z < 4) ? NO_GROUND : 1)
    const p = searchPath({ x: 0, z: 1 }, { ...open, stand: wall })!
    expect(p.at(-1)).toEqual({ x: 6, z: 1 })
    expect(p.some((c) => c.z >= 4)).toBe(true)
    const shut = (x: number, z: number) => (x < 0 || z < 0 || x > 7 || z > 7 || x === 3 ? NO_GROUND : 1)
    expect(searchPath({ x: 0, z: 1 }, { ...open, stand: shut })).toBe(null)
    expect(searchPath({ x: 0, z: 1 }, { ...open, stand: shut, nearest: true })!.at(-1)).toEqual({ x: 2, z: 1 })
  })
  it('climbs only where there is a link', () => {
    const cliff = (x: number, z: number) => (x < 0 || z < 0 || x > 7 || z > 7 ? NO_GROUND : x < 3 ? 1 : 3)
    expect(searchPath({ x: 0, z: 1 }, { ...open, stand: cliff })).toBe(null)
    const link = (ax: number, az: number, bx: number) => az === 2 && Math.min(ax, bx) === 2
    const p = searchPath({ x: 0, z: 1 }, { ...open, stand: cliff, link })!
    expect(p).toContainEqual({ x: 2, z: 2 })
    expect(p).toContainEqual({ x: 3, z: 2 })
  })
})
