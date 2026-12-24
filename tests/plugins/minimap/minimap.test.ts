import { describe, expect, it } from 'vitest'
import { Cell, distanceTo, Fog, inBounds, placeLabels, scan, type MapSource } from '../../../src/plugins/minimap/mapData'

/** A place drawn with letters: ~ water, . grass, ^ raised grass, = path, # deck. */
function world(rows: string[], ox = 0, oz = 0, known = false): MapSource {
  const at = (x: number, z: number) => rows[z - oz]?.[x - ox] ?? '~'
  return {
    surfaceY: (x, z) => ({ '~': 1, '^': 5 })[at(x, z)] ?? 3,
    getBlock: (x, y, z) => {
      const c = at(x, z)
      if (c === '~') return y < 1 ? 'sand' : 'water'
      const top = c === '^' ? 5 : 3
      return y >= top ? 'air' : c === '=' ? 'path' : c === '#' ? 'planks' : 'grass'
    },
    isLiquid: (id) => id === 'water',
    waterKind: () => (known ? 'river' : null),
    isPath: (id) => id === 'path',
    isDeck: (id) => id === 'planks',
  }
}

describe('map data', () => {
  const rows = ['~~~~~~', '~....~', '~.~=.~', '~.^#.~', '~~~~~~']

  it('tells water from the sea bed under it, and sea from ponds', () => {
    const m = scan(world(rows), { x: 0, z: 0, w: 6, d: 5 })
    const kind = (x: number, z: number) => m.kind[z * 6 + x]
    expect(kind(0, 0)).toBe(Cell.Sea)
    expect(kind(2, 2)).toBe(Cell.Pond)
    expect(kind(3, 2)).toBe(Cell.Path)
    expect(kind(3, 3)).toBe(Cell.Deck)
    expect(kind(1, 1)).toBe(Cell.Land)
    expect(m.height[3 * 6 + 2]).toBe(5)
    expect(m.blocks[m.top[6 + 1]!]).toBe('grass')
    expect(m.land).toEqual({ x: 1, z: 1, w: 4, d: 3 })
  })

  it('believes the generator about water', () => {
    expect(scan(world(rows, 0, 0, true), { x: 0, z: 0, w: 6, d: 5 }).kind[0]).toBe(Cell.River)
  })

  it('reads an islet at its own coordinates the same', () => {
    const home = scan(world(rows), { x: 0, z: 0, w: 6, d: 5 })
    const away = scan(world(rows, 2048, 2048), { x: 2048, z: 2048, w: 6, d: 5 })
    expect(Array.from(away.kind)).toEqual(Array.from(home.kind))
    expect(inBounds(away, 2050, 2050)).toBe(true)
    expect(inBounds(home, 2050, 2050)).toBe(false)
  })

  it('measures how far the land is', () => {
    const m = scan(world(['~~~~.']), { x: 0, z: 0, w: 5, d: 1 })
    expect(Array.from(distanceTo(m, (k) => k === Cell.Land, 3))).toEqual([3, 3, 2, 1, 0])
  })
})

describe('fog', () => {
  it('opens round the player and stays open', () => {
    const f = new Fog(64, 64)
    expect(f.seen(20, 20)).toBe(false)
    expect(f.reveal(20, 20, 6)).toBe(true)
    expect(f.seen(20, 20)).toBe(true)
    expect(f.seen(40, 20)).toBe(false)
    const v = f.version
    expect(f.reveal(20, 20, 6)).toBe(false)
    expect(f.version).toBe(v)
    f.reveal(-3, 70, 6) // off the edge: no harm
    expect(f.seen(-1, 0)).toBe(false)
  })

  it('comes back from a save as it was', () => {
    const f = new Fog(128, 128)
    f.reveal(30, 90, 12)
    const back = Fog.load(JSON.parse(JSON.stringify(f.save())), 128, 128)
    for (let z = 0; z < 128; z += 2) for (let x = 0; x < 128; x += 2) expect(back.seen(x, z)).toBe(f.seen(x, z))
    expect(back.open).toBe(false)
    expect(Fog.load(new Fog(128, 128, true).save(), 128, 128).open).toBe(true)
  })

  it('opens the place when the data is broken or of another size', () => {
    const saved = new Fog(64, 64).save()
    for (const bad of [null, 'x', {}, { ...saved, seen: 'zz' }, { ...saved, seen: 5 }]) expect(Fog.load(bad, 64, 64).open).toBe(true)
    expect(Fog.load(saved, 128, 128).open).toBe(true)
  })
})

describe('names on the map', () => {
  it('never overlap each other or an icon, and give way to the first', () => {
    const spot = (x: number, y: number) => ({ x, y, r: 10, w: 60, h: 14 })
    const at = placeLabels([spot(100, 100), spot(110, 104), spot(105, 110), spot(5, 5)], 200, 200)
    expect(at[0]).not.toBeNull()
    const boxes = at.filter((p) => p !== null).map((p) => [p.x - 30, p.y - 7, p.x + 30, p.y + 7] as const)
    // (the three that crowd each other cannot all be named, yet more than one name is on the map)
    expect(boxes.length).toBeGreaterThanOrEqual(2)
    expect(boxes.length).toBeLessThan(4)
    for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) expect(a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]).toBe(false)
    for (const b of boxes) expect(b[0] >= 0 && b[1] >= 0 && b[2] <= 200 && b[3] <= 200).toBe(true)
  })
})
