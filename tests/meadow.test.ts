import { describe, expect, it } from 'vitest'
import { cellsOf, growMeadow, Kind, STRIDE, Took, Top, type MeadowGround, type MeadowRules } from '../src/plugins/meadow/scatter'

const rules: MeadowRules = { tufts: 3, patchScale: 0.15, patchiness: 0.6, clover: 0.08, pebbles: 0.04, shells: 0.1, reeds: 0.5, lilies: 0.3, density: 1 }

/** 40 × 40: lawn at y 3 (x < 20), a step up to y 4 (x 10…19, z < 10), sand x 20…24, water beyond (bed 1, surface 3). */
function ground(): MeadowGround {
  const sizeX = 40
  const sizeZ = 40
  const n = sizeX * sizeZ
  const g: MeadowGround = { sizeX, sizeZ, land: new Int16Array(n), top: new Uint8Array(n), surface: new Int16Array(n), blocked: new Uint8Array(n) }
  for (let z = 0; z < sizeZ; z++)
    for (let x = 0; x < sizeX; x++) {
      const i = x + z * sizeX
      if (x < 20) {
        g.top[i] = Top.Lawn
        g.land[i] = x >= 10 && z < 10 ? 4 : 3
      } else if (x < 25) {
        g.top[i] = Top.Sand
        g.land[i] = 3
      } else {
        g.top[i] = Top.Water
        g.land[i] = 1
        g.surface[i] = 3
      }
    }
  return g
}

const each = (m: ReturnType<typeof growMeadow>, k: Kind, fn: (x: number, y: number, z: number, i: number) => void) => {
  const a = m.items[k]!
  for (let i = 0; i < m.counts[k]!; i++) fn(a[i * STRIDE]!, a[i * STRIDE + 1]!, a[i * STRIDE + 2]!, i)
}

describe('meadow', () => {
  it('grows thicker along the edges of a lawn when asked to, and the same elsewhere', () => {
    const edge = (m: ReturnType<typeof growMeadow>, from: number, to: number) => {
      let n = 0
      each(m, Kind.Tuft, (x, _y, z) => void (x >= from && x < to && z >= 15 && z < 35 && n++)) // away from the map's ends
      return n
    }
    const plain = growMeadow(ground(), 7, rules)
    const edged = growMeadow(ground(), 7, { ...rules, edging: 0.6 })
    expect(edge(edged, 19, 20)).toBeGreaterThan(edge(plain, 19, 20))
    expect(edge(edged, 4, 8)).toBe(edge(plain, 4, 8))
  })
  it('covers the lawns with grass, the beach with shells, the shallows with reeds', () => {
    const m = growMeadow(ground(), 7, rules)
    expect(m.counts[Kind.Tuft]).toBeGreaterThan(20 * 40 * 1.2)
    each(m, Kind.Tuft, (x) => expect(x).toBeLessThan(20))
    expect(m.counts[Kind.Shell]).toBeGreaterThan(0)
    each(m, Kind.Shell, (x) => {
      expect(x).toBeGreaterThanOrEqual(20)
      expect(x).toBeLessThan(25)
    })
    expect(m.counts[Kind.Reed]).toBeGreaterThan(0)
    // reeds by the bank only, standing on the bed
    each(m, Kind.Reed, (x, y) => {
      expect(x).toBeGreaterThanOrEqual(25)
      expect(x).toBeLessThan(26)
      expect(y).toBe(1)
    })
    // lilies further out, on the surface
    each(m, Kind.Lily, (x, y) => {
      expect(x).toBeGreaterThanOrEqual(26)
      expect(x).toBeLessThan(28)
      expect(y).toBe(3)
    })
  })

  it('grows no bush where grass was pulled up', () => {
    const BUSHY = { ...rules, bushEdge: 0.3, bushNear: 1, bushField: 0.1 }
    const bushes = (m: ReturnType<typeof growMeadow>) => {
      const out = new Set<string>()
      each(m, Kind.Bush, (x, _y, z) => void out.add(`${x},${z}`))
      return out
    }
    const before = bushes(growMeadow(ground(), 7, BUSHY))
    expect(before.size).toBeGreaterThan(0)
    const pulled = ground()
    for (let z = 12; z < 30; z += 3) for (let x = 2; x < 18; x += 3) pulled.blocked![x + z * pulled.sizeX] = 2
    for (const b of bushes(growMeadow(pulled, 7, BUSHY))) expect(before).toContain(b)
  })

  it('stands everything on its cell, keeping off the edge where the ground drops', () => {
    const g = ground()
    const m = growMeadow(g, 7, rules)
    each(m, Kind.Tuft, (x, y, z) => {
      expect(y).toBe(g.land[Math.floor(x) + Math.floor(z) * g.sizeX])
      // the raised step's edge at x = 10 (the high side) faces lower ground to the west
      if (y === 4 && Math.floor(x) === 10) expect(x - 10).toBeGreaterThanOrEqual(0.09)
    })
  })

  it('is the same for the same world and seed, and follows the density', () => {
    const a = growMeadow(ground(), 7, rules)
    const b = growMeadow(ground(), 7, rules)
    expect(Array.from(a.counts)).toEqual(Array.from(b.counts))
    expect(Array.from(a.items[Kind.Tuft]!.subarray(0, a.counts[Kind.Tuft]! * STRIDE))).toEqual(
      Array.from(b.items[Kind.Tuft]!.subarray(0, b.counts[Kind.Tuft]! * STRIDE)),
    )
    const half = growMeadow(ground(), 7, { ...rules, density: 0.5 })
    expect(half.counts[Kind.Tuft]!).toBeLessThan(a.counts[Kind.Tuft]! * 0.65)
    expect(half.counts[Kind.Tuft]!).toBeGreaterThan(a.counts[Kind.Tuft]! * 0.35)
    const other = growMeadow(ground(), 8, rules)
    expect(other.items[Kind.Tuft]![0]).not.toBe(a.items[Kind.Tuft]![0])
  })

  it('keeps clear of blocked cells and reuses its arrays', () => {
    const g = ground()
    for (let z = 0; z < 5; z++) for (let x = 0; x < 5; x++) g.blocked![x + z * g.sizeX] = 1
    const m = growMeadow(g, 7, rules)
    each(m, Kind.Tuft, (x, _y, z) => expect(x < 5 && z < 5).toBe(false))
    const again = growMeadow(g, 7, rules, m)
    expect(again).toBe(m)
  })
})

describe('meadow shapes', async () => {
  const s = await import('../src/plugins/meadow/shapes')
  const all = {
    tuft: s.tuftShape(7, 0.4),
    clover: s.cloverShape(),
    pebble: s.pebbleShape(),
    shell: s.shellShape(),
    reed: s.reedShape(0.9),
    lily: s.lilyShape(),
    bush: s.bushShape(),
    bloom: s.bloomShape(0.24),
    weed: s.weedShape(0.5, 2),
  }
  it.each(Object.entries(all))('%s is a sound mesh standing on the ground', (name, m) => {
    const n = m.position.length / 3
    expect(n).toBeGreaterThan(3)
    expect(m.index.length % 3).toBe(0)
    for (const i of m.index) expect(i).toBeLessThan(n)
    let minY = Infinity
    let span = 0
    for (let v = 0; v < n; v++) {
      minY = Math.min(minY, m.position[v * 3 + 1]!)
      span = Math.max(span, Math.abs(m.position[v * 3]!), Math.abs(m.position[v * 3 + 2]!))
      expect(Math.hypot(m.normal[v * 3]!, m.normal[v * 3 + 1]!, m.normal[v * 3 + 2]!)).toBeCloseTo(1, 4)
      expect(m.bend[v]).toBeGreaterThanOrEqual(0)
      expect(m.bend[v]).toBeLessThanOrEqual(1)
    }
    expect(minY).toBeGreaterThanOrEqual(-1e-6)
    // a bush fills its cell; the rest stay well inside it
    expect(span).toBeLessThan(name === 'bush' ? 0.75 : 0.6)
  })
  it('keeps a tuft cheap and its roots still', () => {
    const t = all.tuft
    expect(t.index.length / 3).toBeLessThanOrEqual(7 * 5)
    for (let v = 0; v < t.bend.length; v++) if (t.position[v * 3 + 1]! < 1e-6) expect(t.bend[v]).toBe(0)
  })

  it('leaves trodden ground bare, with gravel on it', () => {
    const g = ground()
    g.worn = new Uint8Array(g.land.length)
    // a trail along z = 20 across the lawn
    for (let x = 0; x < 20; x++) g.worn[x + 20 * 40] = 255
    const m = growMeadow(g, 7, { ...rules, pebbles: 0.1 })
    each(m, Kind.Tuft, (_x, _y, z) => expect(Math.floor(z)).not.toBe(20))
    each(m, Kind.Clover, (_x, _y, z) => expect(Math.floor(z)).not.toBe(20))
    let gravel = 0
    each(m, Kind.Pebble, (_x, _y, z) => void (Math.floor(z) === 20 && gravel++))
    expect(gravel).toBeGreaterThan(5)
  })

  it('gathers the tufts of a cell into a clump when asked', () => {
    // spread: the mean distance of a cell's tufts from their own middle
    const spread = (clump: number) => {
      const m = growMeadow(ground(), 7, { ...rules, tufts: 4, patchiness: 0, clump })
      const cells = new Map<number, number[]>()
      each(m, Kind.Tuft, (x, _y, z) => {
        const k = Math.floor(x) + Math.floor(z) * 40
        const list = cells.get(k) ?? []
        list.push(x, z)
        cells.set(k, list)
      })
      let sum = 0
      let n = 0
      for (const l of cells.values()) {
        if (l.length < 4) continue
        let mx = 0
        let mz = 0
        for (let i = 0; i < l.length; i += 2) ((mx += l[i]!), (mz += l[i + 1]!))
        mx /= l.length / 2
        mz /= l.length / 2
        for (let i = 0; i < l.length; i += 2) ((sum += Math.hypot(l[i]! - mx, l[i + 1]! - mz)), n++)
      }
      return sum / n
    }
    expect(spread(0.7)).toBeLessThan(spread(0) * 0.5)
  })

  it('puts bushes at the foot of the terrace and by what stands on the lawn', () => {
    const g = ground()
    // a tree at (5, 30)
    g.blocked![5 + 30 * 40] = 1
    const m = growMeadow(g, 7, { ...rules, bushEdge: 0.6, bushNear: 0.8, bushField: 0 })
    let foot = 0
    let byTree = 0
    each(m, Kind.Bush, (x, y, z) => {
      const cx = Math.floor(x)
      const cz = Math.floor(z)
      // nowhere else: every bush has a wall or a tree beside it
      const wall = (cx === 9 && cz < 10) || (cz === 10 && cx >= 10 && cx < 20)
      const tree = Math.abs(cx - 5) + Math.abs(cz - 30) === 1
      expect(wall || tree).toBe(true)
      if (wall) (foot++, expect(y).toBe(3))
      if (tree) byTree++
    })
    expect(foot).toBeGreaterThan(3)
    expect(byTree).toBeGreaterThan(0)
  })

  it('grows wildflowers in patches, each patch mostly one colour', () => {
    const m = growMeadow(ground(), 7, { ...rules, bloomShare: 0.4, bloomPer: 2, bloomMix: 0 })
    expect(m.counts[Kind.Bloom]).toBeGreaterThan(20)
    // a patch's flowers (neighbouring cells) share the colour slot most of the time
    const slot = new Map<number, number>()
    const a = m.items[Kind.Bloom]!
    for (let i = 0; i < m.counts[Kind.Bloom]!; i++)
      slot.set(Math.floor(a[i * STRIDE]!) + Math.floor(a[i * STRIDE + 2]!) * 40, Math.floor(a[i * STRIDE + 5]! * 4))
    let same = 0
    let pairs = 0
    for (const [cell, c] of slot) {
      const right = slot.get(cell + 1)
      if (right === undefined) continue
      pairs++
      if (right === c) same++
    }
    expect(same / pairs).toBeGreaterThan(0.7)
    each(m, Kind.Bloom, (x) => expect(x).toBeLessThan(20))
  })

  it('only what was taken is gone, the rest of the cell stays', () => {
    const g = ground()
    const full = growMeadow(g, 7, rules)
    const cells = cellsOf(full, g.sizeX, g.sizeZ)
    const i = cells.findIndex((c, n) => (c & Took.Stone) !== 0 && (c & Took.Grass) !== 0 && n % g.sizeX < 20)
    expect(i).toBeGreaterThan(-1)
    g.took = new Uint8Array(g.sizeX * g.sizeZ)
    g.took[i] = Took.Stone
    const after = cellsOf(growMeadow(g, 7, rules), g.sizeX, g.sizeZ)
    expect(after[i]).toBe(cells[i]! & ~Took.Stone)
    expect([...after].filter((c, n) => c !== cells[n])).toHaveLength(1)
  })

  it('a planted bush stands where it was put', () => {
    const g = ground()
    g.planted = new Uint8Array(g.sizeX * g.sizeZ)
    const i = 5 + 30 * g.sizeX
    g.planted[i] = 1
    expect(cellsOf(growMeadow(g, 7, rules), g.sizeX, g.sizeZ)[i]! & Took.Bush).toBe(Took.Bush)
  })
})
