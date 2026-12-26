import { describe, expect, it } from 'vitest'
import { Kind, Took } from '../../../src/plugins/meadow/kinds'
import { cellsOf, commonKinds, growMeadow, lawnEdges, kindOf, STRIDE, type MeadowRules } from '../../../src/plugins/meadow/scatter'
import { Top, Water, type MeadowGround } from '../../../src/plugins/meadow/land'
import { upgrade } from '../../helpers/saves'

const rules: MeadowRules = { tufts: 3, patchScale: 0.15, patchiness: 0.6, clover: 0.08, pebbles: 0.04, shells: 0.1, reeds: 0.5, density: 1 }

/** 40 × 40: lawn at y 3 (x < 20), a step up to y 4 (x 10…19, z < 10), sand x 20…24, the sea beyond (bed 1, drawn at 2.875). */
function ground(): MeadowGround {
  const sizeX = 40
  const sizeZ = 40
  const n = sizeX * sizeZ
  const g: MeadowGround = {
    sizeX,
    sizeZ,
    land: new Int16Array(n),
    top: new Uint8Array(n),
    surface: new Float32Array(n),
    water: new Uint8Array(n),
    blocked: new Uint8Array(n),
  }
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
        g.surface[i] = 2.875
        g.water[i] = Water.Sea
      }
    }
  return g
}

const total = (m: ReturnType<typeof growMeadow>, k: Kind) => m.counts[k]!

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
  })

  it('grows nothing on land through a rock either, and leaves the rest as it was', () => {
    const inside = (z: number) => z > 5 && z < 6
    const all = (g: MeadowGround) => {
      const out: string[] = []
      const m = growMeadow(g, 7, rules)
      for (const k of [Kind.Tuft, Kind.Clover, Kind.Bloom, Kind.Pebble]) each(m, k, (x, _y, z) => void out.push(`${k} ${x},${z}`))
      return out
    }
    const free = all(ground())
    const left = all({ ...ground(), rock: (_x, z) => inside(z) })
    expect(free.length).toBeGreaterThan(left.length)
    expect(left).toEqual(free.filter((k) => !inside(Number(k.split(',')[1]))))
  })

  it('grows no reed through a rock, and leaves the others where they were', () => {
    const all: string[] = []
    each(growMeadow(ground(), 7, rules), Kind.Reed, (x, _y, z) => void all.push(`${x},${z}`))
    const inside = (z: number) => z > 15 && z < 25
    const left: string[] = []
    each(growMeadow({ ...ground(), rock: (_x, z) => inside(z) }, 7, rules), Kind.Reed, (x, _y, z) => void left.push(`${x},${z}`))
    expect(left.length).toBeLessThan(all.length)
    expect(left).toEqual(all.filter((at) => !inside(Number(at.split(',')[1]))))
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
    const after = bushes(growMeadow(pulled, 7, BUSHY))
    // (bushes still grow where nothing was pulled up, and fewer of them)
    expect(after.size).toBeGreaterThan(0)
    expect(after.size).toBeLessThan(before.size)
    for (const b of after) expect(before).toContain(b)
  })

  it('stands everything on its cell, keeping off the edge where the ground drops', () => {
    const g = ground()
    const m = growMeadow(g, 7, rules)
    let onEdge = 0
    each(m, Kind.Tuft, (x, y, z) => {
      expect(y).toBe(g.land[Math.floor(x) + Math.floor(z) * g.sizeX])
      // the raised step's edge at x = 10 (the high side) faces lower ground to the west
      if (y === 4 && Math.floor(x) === 10) {
        onEdge++
        expect(x - 10).toBeGreaterThanOrEqual(0.09)
      }
    })
    expect(onEdge).toBeGreaterThan(0)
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

  it('grows the grass alone thicker with the quality level, and nothing else', () => {
    const a = growMeadow(ground(), 7, rules)
    const lush = growMeadow(ground(), 7, { ...rules, grass: 2 })
    expect(lush.counts[Kind.Tuft]!).toBeGreaterThan(a.counts[Kind.Tuft]! * 1.6)
    for (const k of [Kind.Clover, Kind.Pebble, Kind.Shell, Kind.Reed]) expect(lush.counts[k]).toBe(a.counts[k])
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
  const s = { ...(await import('../../../src/plugins/meadow/shapes')), ...(await import('../../../src/plugins/meadow/grass')) }
  const all = {
    tuft: s.tuftShape(7, 0.4),
    clover: s.cloverShape(),
    pebble: s.pebbleShape(),
    shell: s.shellShape(),
    reed: s.reedShape(0.9),
    lily: s.lilyShape(),
    bush: s.bushShape(),
    bloom: s.bloomShape(0.24),
    turf: s.turfShape(12, 0.16),
    plume: s.plumeShape(0.5),
    weed: s.weedShape(0.5, 2),
    'voxel tuft': s.tuftShape(7, 0.4, 1 / 32),
    'voxel turf': s.turfShape(12, 0.16, 1 / 32),
  }
  it.each(['voxel tuft', 'voxel turf'] as const)('%s is drawn in upright boxes on its grid', (name) => {
    const m = all[name]
    const half = 1 / 64
    for (let v = 0; v < m.position.length; v++) {
      const steps = m.position[v]! / half
      expect(Math.abs(steps - Math.round(steps))).toBeLessThan(1e-3)
    }
    // boxes: four corners a face, two triangles each
    expect(m.index.length / 6).toBe(m.position.length / 12)
  })
  it('keeps the usual grass as it was when no grid is asked for', () => {
    expect(Array.from(s.tuftShape(7, 0.4, 0).position)).toEqual(Array.from(all.tuft.position))
    expect(all['voxel tuft'].position.length).not.toBe(all.tuft.position.length)
  })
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
    // (grass and stalks start a little under it: on a slope their feet do not hang in the air)
    expect(minY).toBeGreaterThanOrEqual(-0.025)
    expect(minY).toBeLessThan(0.07)
    // a bush, reeds and turf fill their cell; the rest stay well inside it
    expect(span).toBeLessThan(name === 'bush' ? 0.75 : name === 'turf' || name === 'reed' ? 0.7 : 0.6)
  })
  it('keeps a tuft cheap and its roots still', () => {
    const t = all.tuft
    expect(t.index.length / 3).toBeLessThanOrEqual(7 * 5)
    const roots = Array.from(t.bend).filter((_, v) => t.position[v * 3 + 1]! < 1e-6)
    expect(roots.length).toBeGreaterThan(0)
    expect(Math.max(...roots.map(Math.abs))).toBe(0)
  })
})

describe('what grows where on the meadow', () => {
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

  describe('along trails and banks', () => {
    const GROWN = { ...rules, bushEdge: 0.3, bushNear: 0.2, bushField: 0.03, bloomShare: 0.4, bloomPer: 1.5 }
    const BORDERS = { ...GROWN, borderBush: 0.4, borderBloom: 1 }
    /** The same ground with a dirt path across the lawn (z 20…21) and a worn trail (z 30). */
    const crossed = () => {
      const g = ground()
      g.worn = new Uint8Array(g.sizeX * g.sizeZ)
      for (let x = 0; x < 20; x++) {
        for (const z of [20, 21]) g.top[x + z * g.sizeX] = Top.None
        g.worn[x + 30 * g.sizeX] = 120
      }
      return g
    }
    const cells = (m: ReturnType<typeof growMeadow>, k: Kind) => {
      const out: string[] = []
      each(m, k, (x, y, z, i) => void out.push([x, y, z, m.items[k]![i * STRIDE + 4]].join()))
      return out
    }
    const inRow = (m: ReturnType<typeof growMeadow>, k: Kind, from: number, to: number) => {
      let n = 0
      each(m, k, (x, _y, z) => void (x > 1 && x < 18 && z >= from && z < to && n++))
      return n
    }

    it('grow more bushes and flowers when asked to, and no more in the open', () => {
      const plain = growMeadow(crossed(), 7, GROWN)
      const more = growMeadow(crossed(), 7, BORDERS)
      for (const k of [Kind.Bush, Kind.Bloom]) {
        expect(inRow(more, k, 19, 20) + inRow(more, k, 22, 23)).toBeGreaterThan(inRow(plain, k, 19, 20) + inRow(plain, k, 22, 23))
        expect(inRow(more, k, 24, 28)).toBe(inRow(plain, k, 24, 28))
      }
    })

    it('keep every plant that grew there before', () => {
      const plain = growMeadow(crossed(), 7, GROWN)
      const more = growMeadow(crossed(), 7, BORDERS)
      for (const k of [Kind.Bush, Kind.Bloom]) expect(new Set(cells(more, k))).toEqual(new Set([...cells(more, k), ...cells(plain, k)]))
    })

    it('flowers stand in clumps when asked to: more of them in the same cells', () => {
      const plain = growMeadow(ground(), 7, GROWN)
      const clumps = growMeadow(ground(), 7, { ...GROWN, bloomClump: 2 })
      const flowering = (m: ReturnType<typeof growMeadow>) => cellsOf(m, 40, 40).map((c) => c & Took.Bloom)
      expect(total(clumps, Kind.Bloom)).toBeGreaterThan(total(plain, Kind.Bloom) * 1.5)
      expect(flowering(clumps)).toEqual(flowering(plain))
      expect(new Set(cells(clumps, Kind.Bloom))).toEqual(new Set([...cells(clumps, Kind.Bloom), ...cells(plain, Kind.Bloom)]))
    })

    it('leave the trail itself clear, and what was taken stays gone', () => {
      const g = crossed()
      expect(inRow(growMeadow(g, 7, BORDERS), Kind.Bush, 30, 31)).toBe(0)
      g.took = new Uint8Array(g.sizeX * g.sizeZ).fill(Took.Bush | Took.Bloom)
      const m = growMeadow(g, 7, BORDERS)
      expect(total(m, Kind.Bush)).toBe(0)
      expect(total(m, Kind.Bloom)).toBe(0)
    })

    it('never come up in a flower bed or over a thing lying there, though what grew there before stays', () => {
      const g = crossed()
      const taken = new Uint8Array(g.sizeX * g.sizeZ)
      for (let x = 0; x < 20; x++) taken[x + 22 * g.sizeX] = 1
      g.edges = lawnEdges(g, taken)
      const m = growMeadow(g, 7, BORDERS)
      const plain = growMeadow(crossed(), 7, GROWN)
      for (const k of [Kind.Bush, Kind.Bloom]) {
        expect(inRow(m, k, 22, 23)).toBe(inRow(plain, k, 22, 23))
        expect(inRow(m, k, 19, 20)).toBeGreaterThan(inRow(plain, k, 19, 20))
      }
    })

    it('do not spring up the moment a path is laid: the edges are those of the morning', () => {
      const g = crossed()
      g.edges = lawnEdges(g)
      const before = growMeadow(g, 7, BORDERS)
      const bushes = inRow(before, Kind.Bush, 24, 28)
      for (let x = 0; x < 20; x++) g.top[x + 25 * g.sizeX] = Top.None
      expect(inRow(growMeadow(g, 7, BORDERS), Kind.Bush, 24, 28)).toBeLessThanOrEqual(bushes)
      g.edges = lawnEdges(g, undefined, g.edges)
      expect(inRow(growMeadow(g, 7, BORDERS), Kind.Bush, 24, 28)).toBeGreaterThan(bushes)
    })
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

  it('a planted bush stands on trodden ground too, where nothing grows by itself', () => {
    const g = ground()
    g.worn = new Uint8Array(g.sizeX * g.sizeZ).fill(255)
    g.planted = new Uint8Array(g.sizeX * g.sizeZ)
    const i = 5 + 30 * g.sizeX
    g.planted[i] = 1
    const m = growMeadow(g, 7, rules)
    expect(cellsOf(m, g.sizeX, g.sizeZ)[i]! & Took.Bush).toBe(Took.Bush)
    expect(m.counts[Kind.Bush]).toBe(1)
    expect(m.counts[Kind.Bloom]).toBe(0)
  })
})

describe('how the lawn grows', async () => {
  const { dayGrowth, grow, tallness, thickness, throughYear } = await import('../../../src/plugins/meadow/growth')
  /** Days the winter is waited through before giving up: nothing grows then. */
  const NEVER = 50
  const g = { perDay: { spring: 0.34, summer: 0.25, autumn: 0.17, winter: 0 }, rain: 1.6 }

  it('brings back what was pulled up in a few days, sooner in spring and after rain, not in winter', () => {
    const days = (season: 'spring' | 'autumn' | 'winter', rained: boolean) => {
      const growing = new Map([[7, 0]])
      let n = 0
      while (growing.size && n < NEVER) (grow(growing, dayGrowth(g, season, rained)), n++)
      return n
    }
    expect(days('spring', false)).toBe(3)
    expect(days('spring', true)).toBe(2)
    expect(days('autumn', false)).toBe(6)
    expect(days('winter', true)).toBe(NEVER)
  })

  it('sprouts few and short, then thick and tall', () => {
    expect(thickness(0)).toBe(0)
    expect(tallness(0)).toBe(0)
    for (const f of [thickness, tallness]) {
      expect(f(0.2)).toBeGreaterThan(0)
      expect(f(0.2)).toBeLessThan(f(0.7))
      expect(f(1)).toBe(1)
    }
  })

  it('follows the year without a jump, around its end too', () => {
    const year = [0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0.5]
    expect(throughYear(year, 5, 15)).toBeCloseTo(1)
    expect(throughYear(year, 11, 30)).toBeCloseTo(throughYear(year, 0, 1), 1)
  })

  it('stands bare where it was just pulled, and thinner until it is back', () => {
    const at = (v: number) => {
      const land = ground()
      land.grown = new Uint8Array(land.sizeX * land.sizeZ).fill(v)
      return growMeadow(land, 7, { ...rules, turf: 1, plumes: 0.5 })
    }
    const [bare, half, full] = [at(0), at(128), at(255)]
    for (const k of [Kind.Tuft, Kind.Turf, Kind.Plume, Kind.Clover]) expect(total(bare, k)).toBe(0)
    expect(total(half, Kind.Tuft)).toBeGreaterThan(0)
    expect(total(half, Kind.Tuft)).toBeLessThan(total(full, Kind.Tuft))
    expect(total(full, Kind.Plume)).toBeGreaterThan(0)
    expect(total(half, Kind.Plume)).toBe(0)
  })

  it('lays turf on level lawn alone, a cell at a time', () => {
    const land = ground()
    const m = growMeadow(land, 7, { ...rules, turf: 1 })
    expect(total(m, Kind.Turf)).toBeGreaterThan(400)
    each(m, Kind.Turf, (x, _y, z) => {
      const i = Math.floor(x) + Math.floor(z) * land.sizeX
      expect(land.top[i]).toBe(Top.Lawn)
      for (const d of [1, -1, land.sizeX, -land.sizeX]) expect(land.land[i + d]!).toBeGreaterThanOrEqual(land.land[i]!)
    })
    expect(total(growMeadow(land, 7, rules), Kind.Turf)).toBe(0)
  })
})

describe('kinds of wildflowers', () => {
  it('are over while snow lies about: dry stalks stand in some of their cells, all else as it was', () => {
    const flowery = { ...rules, bushField: 0.1, bloomShare: 0.6, bloomPer: 2 }
    const summer = growMeadow(ground(), 7, flowery)
    const winter = growMeadow(ground(), 7, { ...flowery, withered: 0.5 })
    expect(total(summer, Kind.Bloom)).toBeGreaterThan(50)
    expect(total(winter, Kind.Bloom)).toBe(0)
    // (nothing to dig up either)
    expect(cellsOf(winter, 40, 40).some((c) => c & Took.Bloom)).toBe(false)
    const cells = cellsOf(summer, 40, 40)
    expect(total(winter, Kind.Plume)).toBeGreaterThan(0)
    each(winter, Kind.Plume, (x, _y, z) => expect(cells[Math.floor(x) + Math.floor(z) * 40]! & Took.Bloom).toBe(Took.Bloom))
    for (const k of [Kind.Tuft, Kind.Clover, Kind.Pebble, Kind.Shell, Kind.Reed, Kind.Bush]) expect(total(winter, k)).toBe(total(summer, k))
  })

  it('mixes into a patch only what is next to its own kind', () => {
    const tints = (mix: number) => {
      const m = growMeadow(ground(), 7, { ...rules, bloomShare: 0.9, bloomPer: 2, bloomMix: mix, bloomStray: 0.3 })
      return Array.from({ length: m.counts[Kind.Bloom]! }, (_, i) => m.items[Kind.Bloom]![i * STRIDE + 5]!)
    }
    const [own, mixed] = [tints(0), tints(1)]
    expect(own.length).toBeGreaterThan(10)
    expect(mixed).toHaveLength(own.length)
    expect(mixed.some((t, i) => Math.abs(t - own[i]!) > 0.05)).toBe(true)
    for (const [i, t] of mixed.entries()) {
      expect(Math.abs(t - own[i]!)).toBeLessThanOrEqual(0.151)
      expect(t).toBeGreaterThanOrEqual(0)
      expect(t).toBeLessThan(1)
    }
  })

  it('gives each place a few neighbouring kinds, and every kind a place', () => {
    const tints = Array.from({ length: 50 }, (_, i) => i / 50)
    const all = new Set<number>()
    for (let at = 0; at < 60; at++) {
      const here = new Set(tints.map((t) => kindOf(t, 10, 3, at, 7)))
      expect(here.size).toBe(3)
      for (const k of here) all.add(k)
    }
    expect([...all].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(new Set(tints.map((t) => kindOf(t, 4, 4, 5, 7)))).toEqual(new Set([0, 1, 2, 3]))
    expect(kindOf(0.999, 2, 3, 5, 7)).toBe(1)
  })

  it('keeps the commonest kinds of a place and turns the rest into the nearest of them', () => {
    const counts = new Int32Array([0, 9, 1, 0, 4, 2, /* a place of one kind */ 0, 0, 0, 5, 0, 0, /* an empty one */ 0, 0, 0, 0, 0, 0])
    const to = [...commonKinds(counts, 6, 2)]
    expect(to.slice(0, 6)).toEqual([1, 1, 1, 4, 4, 4])
    expect(to.slice(6, 12)).toEqual([3, 3, 3, 3, 3, 3])
    expect(new Set(to.slice(12)).size).toBe(1)
    expect([...commonKinds(new Int32Array([1, 2, 3]), 3, 5)]).toEqual([0, 1, 2])
  })
})

describe('meadow saves', async () => {
  const { MEADOW_MIGRATIONS } = await import('../../../src/plugins/meadow/index')
  // a step for every past version: the version saved now is the one after the last of them
  const version = Math.max(...Object.keys(MEADOW_MIGRATIONS).map(Number)) + 1
  const migrateMeadow = (data: unknown, from: number) => upgrade({ version, migrations: MEADOW_MIGRATIONS }, data, from)

  it('reads old saves: pulled grass starts to grow back, the rest stays taken', () => {
    expect(
      migrateMeadow(
        {
          took: [
            [1, Took.Grass],
            [2, Took.Grass | Took.Stone],
            [3, Took.Bush],
          ],
          planted: [9],
        },
        2,
      ),
    ).toEqual({
      took: [
        [2, Took.Stone],
        [3, Took.Bush],
      ],
      planted: [9],
      growing: [
        [1, 0],
        [2, 0],
      ],
    })
    expect(migrateMeadow({ trimmed: [5] }, 1)).toEqual({ took: [[5, Took.All & ~Took.Grass]], planted: [], growing: [[5, 0]] })
  })
})
