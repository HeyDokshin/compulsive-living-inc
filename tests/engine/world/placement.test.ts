import { describe, expect, it } from 'vitest'
import { faultAt, mainland, nearDrop, NO_GROUND, relaxSteps, ringSearch, Use, type SiteMap, type SiteRules } from '../../../src/engine/world/siteRules'

const rules: SiteRules = { clearance: 1, edge: 1, step: 1 }

/** A map drawn in text: `.` ground, `^` a block higher, `~` water, `T` a thing, `B` a one-cell building, `H` a house, `P` someone, `w` a weed. */
function draw(...rows: string[]): SiteMap {
  const sizeX = rows[0]!.length
  const sizeZ = rows.length
  const stand = new Int16Array(sizeX * sizeZ)
  const use = new Uint8Array(sizeX * sizeZ)
  rows.forEach((row, z) =>
    [...row].forEach((c, x) => {
      const i = x + z * sizeX
      stand[i] = c === '~' ? NO_GROUND : c === '^' ? 9 : 8
      use[i] = { T: Use.Thing, B: Use.Thing | Use.Building, H: Use.Thing | Use.Building | Use.House, P: Use.Body, w: Use.Wild }[c] ?? 0
    }),
  )
  return { sizeX, sizeZ, stand, use }
}

describe('placement rules', () => {
  it('gives a building a free ring all round', () => {
    const b = { w: 2, d: 2 }
    expect(faultAt(draw('......', '......', '......', '......', '......', '......'), 2, 2, b, rules)).toBeNull()
    for (const [x, z] of [
      [1, 1],
      [4, 4],
      [1, 3],
      [2, 4],
    ]) {
      const rows = Array.from({ length: 6 }, (_, rz) => [...'......'].map((c, rx) => (rx === x && rz === z ? 'T' : c)).join(''))
      expect(faultAt(draw(...rows), 2, 2, b, rules)).toBe('crowded')
    }
    // two cells away is far enough
    expect(faultAt(draw('T.....', '......', '......', '......', '......', '.....T'), 2, 2, b, rules)).toBeNull()
  })

  it('keeps houses two cells from other buildings, whatever else is let go', () => {
    const gap: SiteRules = { ...rules, gap: 2 }
    const house = { w: 2, d: 2 }
    // one free cell between them, then two: only the second is far enough
    expect(faultAt(draw('B.....', '......', '......', '......', '......', '......'), 2, 2, house, gap, ['edge', 'clearance'])).toBe('crowded')
    expect(faultAt(draw('B......', '.......', '.......', '.......', '.......', '.......', '.......'), 3, 3, house, gap, ['edge', 'clearance'])).toBeNull()
    // a thing that is no building may stand nearer once the ring is let go, and a one-cell thing by a house's wall (its mailbox) too
    expect(faultAt(draw('T.....', '......', '......', '......', '......', '......'), 2, 2, house, gap, ['edge', 'clearance'])).toBeNull()
    expect(faultAt(draw('......', '..B...', '......', '......'), 3, 1, { building: true }, gap, ['edge', 'clearance'])).toBeNull()
  })

  it('lets a house that stood there grow up to a one-cell building, but not to a house or with its doorway shut', () => {
    const gap: SiteRules = { ...rules, gap: 2 }
    const all = ['edge', 'clearance'] as const
    const house = { w: 2, d: 2 }
    const at = (x: number, z: number, c: string) =>
      draw(...Array.from({ length: 7 }, (_, rz) => [...'.......'].map((o, rx) => (rx === x && rz === z ? c : o)).join('')))
    // a new house keeps two cells from both; one that stood there only from the other house
    for (const [x, z] of [
      [1, 2],
      [2, 3],
      [5, 4],
      [3, 6],
    ] as const) {
      expect(faultAt(at(x, z, 'B'), 3, 3, house, gap, all)).toBe('crowded')
      expect(faultAt(at(x, z, 'B'), 3, 3, { ...house, stood: true }, gap, all)).toBeNull()
      expect(faultAt(at(x, z, 'H'), 3, 3, { ...house, stood: true }, gap, all)).toBe('crowded')
    }
    // right before its front, or under it: never
    expect(faultAt(at(4, 5, 'B'), 3, 3, { ...house, stood: true }, gap, all)).toBe('crowded')
    expect(faultAt(at(3, 3, 'B'), 3, 3, { ...house, stood: true }, gap, all)).toBe('taken')
  })

  it('keeps everything out of a building’s ring, but not trees out of each other’s', () => {
    const m = draw('.......', '.......', '..B.T..', '.......', '.......')
    expect(faultAt(m, 3, 3, {}, rules)).toBe('crowded')
    expect(faultAt(m, 5, 2, {}, rules)).toBeNull()
  })

  it('puts nothing inside anything', () => {
    const m = draw('.....', '.TP..', '..w..', '.....', '.....')
    expect(faultAt(m, 1, 1, { anywhere: true }, rules)).toBe('taken')
    expect(faultAt(m, 2, 1, { anywhere: true }, rules)).toBe('taken')
    expect(faultAt(m, 2, 2, {}, rules)).toBe('taken')
    // even with every other rule let go
    expect(faultAt(m, 2, 1, { w: 2, d: 2 }, rules, ['edge', 'clearance'])).toBe('taken')
    // a building takes a weed's place, though
    expect(faultAt(draw('....', '.ww.', '.ww.', '....'), 1, 1, { w: 2, d: 2 }, rules)).toBeNull()
  })

  it('keeps off drops and water, not off the foot of a bank', () => {
    const m = draw('.......', '...^^^^', '...^^^^', '...^^^^', '...^^^^')
    expect(faultAt(m, 3, 3, {}, rules)).toBe('edge')
    expect(faultAt(m, 4, 2, {}, rules)).toBeNull()
    expect(faultAt(m, 2, 3, {}, rules)).toBe(null)
    // diagonally too
    expect(faultAt(draw('...', '.^.', '...'), 1, 1, {}, rules)).toBe('edge')
    const shore = draw('......', '......', '...~~~')
    expect(faultAt(shore, 2, 1, {}, rules)).toBe('edge')
    expect(faultAt(shore, 2, 1, { shore: true }, rules)).toBeNull()
    expect(faultAt(shore, 3, 2, { shore: true, anywhere: true }, rules)).toBe('ground')
    expect(nearDrop((x, z) => shore.stand[x + z * 6] ?? -1, 4, 1, 1)).toBe(true)
  })

  it('wants level ground for a building and its ring', () => {
    const m = draw('.....^', '......', '......', '......', '......', '......')
    expect(faultAt(m, 2, 1, { w: 3, d: 2 }, rules)).toBe('edge') // a bank in the ring
    expect(faultAt(m, 1, 2, { w: 3, d: 2 }, rules)).toBeNull()
    expect(faultAt(m, 3, 0, { w: 3, d: 2 }, rules, ['edge', 'clearance'])).toBe('uneven')
  })

  it('lets rules go in order', () => {
    expect(relaxSteps(['edge', 'clearance'])).toEqual([[], ['edge'], ['edge', 'clearance']])
    const m = draw('~~~~~', '~...~', '~..T~', '~...~', '~~~~~')
    const house = { w: 2, d: 3 }
    expect(faultAt(m, 1, 1, house, rules)).not.toBeNull()
    expect(faultAt(m, 1, 1, house, rules, ['edge'])).toBe('crowded')
    expect(faultAt(m, 1, 1, house, rules, ['edge', 'clearance'])).toBeNull()
  })

  it('looks in rings, nearest first, each cell once', () => {
    const seen: string[] = []
    ringSearch(5, 5, 0, 2, (x, z) => (seen.push(`${x},${z}`), false))
    expect(seen[0]).toBe('5,5')
    expect(seen.length).toBe(25)
    expect(new Set(seen).size).toBe(25)
  })
})

describe('the mainland', () => {
  it('is the biggest part one can walk about', () => {
    const m = draw('....~..', '....~..', '....~..')
    for (let i = 0; i < 3; i++) m.stand[i * 7] = 10 // a wall two blocks high
    expect([...mainland(m, 1)].join('')).toBe('0111000'.repeat(3))
    expect([...mainland(m, 2)].join('')).toBe('1111000'.repeat(3))
  })
})
