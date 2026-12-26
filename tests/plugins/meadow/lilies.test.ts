/** Lilies float on still water alone: on ponds, on rivers away from their falls, in bays shut in by land. */
import { describe, expect, it } from 'vitest'
import { LIQUID_INSET } from '../../../src/engine/world/mesher/mesher'
import { Config } from '../../../src/plugins/meadow/config'
import { Top, Water, type MeadowGround } from '../../../src/plugins/meadow/land'
import { shutIn, type LilyRules } from '../../../src/plugins/meadow/lilies'
import { Kind } from '../../../src/plugins/meadow/kinds'
import { growMeadow, STRIDE, type MeadowRules } from '../../../src/plugins/meadow/scatter'
import { waterKindAt } from '../../../src/plugins/terrain/gen'
import { island, SIZE } from '../terrain/terrainIsland'

const lily: LilyRules = Config.parse({}).lily
const rules: MeadowRules = { tufts: 0, patchScale: 0.1, patchiness: 0, clover: 0, pebbles: 0, shells: 0, reeds: 0, lily, density: 1 }
const always = { ...lily, pond: 1, river: 1, bay: 1 }
const WET = { '~': Water.Sea, '=': Water.River, o: Water.Pond } as const
/** The water is drawn here. */
const AT = 3 - LIQUID_INSET

/** Ground drawn with letters: `#` lawn, `~` sea, `=` river, `o` pond. */
function drawn(rows: string[]): MeadowGround {
  const sizeX = rows[0]!.length
  const n = sizeX * rows.length
  const g = { sizeX, sizeZ: rows.length, land: new Int16Array(n), top: new Uint8Array(n), surface: new Float32Array(n), water: new Uint8Array(n) }
  ;[...rows.join('')].forEach((c, i) => {
    const water = WET[c as keyof typeof WET]
    g.land[i] = water ? 1 : 3
    g.top[i] = water ? Top.Water : Top.Lawn
    g.surface[i] = water ? AT : 0
    g.water[i] = water ?? Water.None
  })
  return g
}

/** All the lilies of many seeds: x, y, z, size. */
function lilies(g: MeadowGround, r: LilyRules = always, seeds = 30) {
  const out: Array<{ x: number; y: number; z: number; size: number; seed: number }> = []
  for (let seed = 1; seed <= seeds; seed++) {
    const m = growMeadow(g, seed, { ...rules, lily: r })
    const a = m.items[Kind.Lily]!
    for (let i = 0; i < m.counts[Kind.Lily]!; i++) out.push({ x: a[i * STRIDE]!, y: a[i * STRIDE + 1]!, z: a[i * STRIDE + 2]!, size: a[i * STRIDE + 4]!, seed })
  }
  return out
}

const POND = ['########', '##oooo##', '#oooooo#', '#oooooo#', '##oooo##', '########']

describe('lilies', () => {
  it('lie at the height the water is drawn at', () => {
    const all = lilies(drawn(POND))
    expect(all.length).toBeGreaterThan(0)
    for (const l of all) expect(l.y).toBe(AT)
  })

  it('keep clear of the bank, and of each other', () => {
    const all = lilies(drawn(POND))
    for (const l of all) {
      const half = lily.half * l.size
      const row = POND[Math.floor(l.z)]!
      expect(row[Math.floor(l.x - half)]).toBe('o')
      expect(row[Math.floor(l.x + half)]).toBe('o')
      expect(POND[Math.floor(l.z - half)]![Math.floor(l.x)]).toBe('o')
      expect(POND[Math.floor(l.z + half)]![Math.floor(l.x)]).toBe('o')
      for (const o of all) if (o !== l && o.seed === l.seed) expect(Math.hypot(o.x - l.x, o.z - l.z)).toBeGreaterThan(1)
    }
  })

  it('float neither off an open beach nor out at sea', () => {
    const beach = drawn([...Array<string>(6).fill('#'.repeat(40)), ...Array<string>(20).fill('~'.repeat(40))])
    expect(lilies(beach)).toEqual([])
  })

  it('float in a bay with land round it, off the surf of its shore', () => {
    const bay = Array.from({ length: 24 }, (_, z) => (z < 5 ? '#'.repeat(28) : z < 14 ? '#'.repeat(10) + '~'.repeat(8) + '#'.repeat(10) : '~'.repeat(28)))
    const g = drawn(bay)
    const all = lilies(g)
    expect(all.length).toBeGreaterThan(0)
    for (const l of all) {
      expect(l.z).toBeLessThan(14)
      expect(l.x).toBeGreaterThan(11)
      expect(l.x).toBeLessThan(17)
    }
    expect(shutIn(g, 14, 8, lily.reach)).toBeGreaterThan(lily.shut)
    expect(shutIn(g, 4, 16, lily.reach)).toBeLessThan(0.5)
  })

  it('leave the water by a fall alone', () => {
    const g = drawn(['#'.repeat(24), '='.repeat(24), '='.repeat(24), '#'.repeat(24)])
    // the river drops a block at x = 12
    for (let i = 0; i < g.surface.length; i++) if (g.water[i] && i % 24 >= 12) g.surface[i]! -= 1
    const all = lilies(g)
    expect(all.length).toBeGreaterThan(0)
    for (const l of all) expect(Math.abs(Math.floor(l.x) - 11.5)).toBeGreaterThan(lily.fall)
  })

  it('do not lie against a rock', () => {
    const g = drawn(POND)
    g.rock = (x, _z, r) => x - r < 4
    const all = lilies(g)
    expect(all.length).toBeGreaterThan(0)
    for (const l of all) expect(l.x - lily.half * l.size).toBeGreaterThanOrEqual(4)
  })

  it('move aside in their cell for a small rock', () => {
    const g = drawn(POND)
    const free = lilies(g).length
    // a pebble's worth of rock at the corner of every cell
    g.rock = (x, z, r) => Math.hypot(x - Math.round(x), z - Math.round(z)) < r - 0.35
    const all = lilies(g)
    for (const l of all) expect(Math.hypot(l.x - Math.round(l.x), l.z - Math.round(l.z))).toBeGreaterThanOrEqual(lily.half * l.size + lily.clear - 0.35)
    expect(all.length).toBeGreaterThan(free * 0.6)
  })

  it.each([1, 3, 7, 42, 2024])('are on the island of seed %i, and none of them in the open sea', async (seed) => {
    const { world, data } = await island(seed)
    const n = SIZE * SIZE
    const g: MeadowGround = {
      sizeX: SIZE,
      sizeZ: SIZE,
      land: new Int16Array(n),
      top: new Uint8Array(n),
      surface: new Float32Array(n),
      water: new Uint8Array(n),
    }
    for (let i = 0; i < n; i++) {
      const [x, z] = [i % SIZE, Math.floor(i / SIZE)]
      const y = world.surfaceY(x, z)
      const wet = world.getId(x, y - 1, z) === 'core:water'
      let bed = y
      while (bed > 0 && world.getId(x, bed - 1, z) === 'core:water') bed--
      g.land[i] = bed
      g.top[i] = wet ? Top.Water : Top.Lawn
      g.surface[i] = wet ? y - LIQUID_INSET : 0
      g.water[i] = wet ? { sea: Water.Sea, river: Water.River, pond: Water.Pond }[waterKindAt(data, i)!] : Water.None
    }
    // (the reeds take their share of the banks first)
    const m = growMeadow(g, seed, { ...rules, reeds: Config.parse({}).reeds })
    expect(m.counts[Kind.Reed]).toBeGreaterThan(0)
    const by = { [Water.Sea]: 0, [Water.River]: 0, [Water.Pond]: 0, [Water.None]: 0 }
    const a = m.items[Kind.Lily]!
    for (let i = 0; i < m.counts[Kind.Lily]!; i++) {
      const [x, z] = [Math.floor(a[i * STRIDE]!), Math.floor(a[i * STRIDE + 2]!)]
      const kind = g.water[x + z * SIZE] as Water
      by[kind]++
      if (kind === Water.Sea) expect(shutIn(g, x, z, lily.reach)).toBeGreaterThanOrEqual(lily.shut)
    }
    expect(by[Water.Pond]).toBeGreaterThanOrEqual(4)
    expect(by[Water.River]).toBeGreaterThanOrEqual(3)
    expect(m.counts[Kind.Lily]).toBeGreaterThanOrEqual(12)
  })
})
