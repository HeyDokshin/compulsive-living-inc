import { readFileSync } from 'node:fs'
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import { repoPath, repoText } from '../../helpers/content'
import { Config } from '../../../src/plugins/shop'
import { dressingAt, dressingPlace, DressingSchema } from '../../../src/plugins/rooms/dressing'
import { COUNTER_TOP, goodSpot, planShop, post, SHOP_D, SHOP_W } from '../../../src/plugins/shop/layout'
import { followSpot, giveWay, nextLevel, shelfCount, shelfPool, wayTo } from '../../../src/plugins/shop/levels'
import { fit, ruleFor, ShowSchema } from '../../../src/plugins/shop/showing'

describe('the shop room', () => {
  // its beams, cabinets and shelves are drawn for this height (content/shop/rooms.dressing.json5, tools/models/market.py)
  it('is a hall four blocks high, as its dressing is drawn', () => {
    expect(Config.parse({}).wallHeight).toBe(4)
  })

  it('has its window sills level with the counters that stand before them, and the pots on them', () => {
    const { sill } = Config.parse({})
    expect(sill).toBeGreaterThanOrEqual(COUNTER_TOP)
    const dressing = JSON5.parse(readFileSync(repoPath('content/shop/rooms.dressing.json5'), 'utf8')) as { entries: Array<{ id: string; at: number[][] }> }
    const pots = dressing.entries.find((e) => e.id === 'shop:west_sill')!
    expect(pots.at.map((at) => at[1])).toEqual(pots.at.map(() => sill))
  })
})

describe('shop levels', () => {
  it('a shelf leaves out what is held back for now', () => {
    const items = { has: () => true, tagged: () => [], isTagged: () => false }
    const shelf = { items: ['core:shovel', 'landscaping:big_shovel'] }
    expect(shelfPool(shelf, items)).toEqual(['core:shovel', 'landscaping:big_shovel'])
    expect(shelfPool(shelf, items, (id) => id === 'landscaping:big_shovel')).toEqual(['core:shovel'])
  })

  it('shows a shelf by level, or not yet', () => {
    const daily = { count: 3, levels: [3, 6, 12, 16, 16] }
    expect([1, 2, 3, 4, 5].map((l) => shelfCount(daily, l))).toEqual([3, 6, 12, 16, 16])
    const catalog = { count: 0, levels: [-1, -1, -1, -1, 0] }
    expect(shelfCount(catalog, 4)).toBeNull()
    expect(shelfCount(catalog, 5)).toBe(0)
    expect(shelfCount({ count: 7 }, 3)).toBe(7)
    expect(shelfCount(daily, 9)).toBe(16)
  })

  it('knows the next level', () => {
    const levels = [
      { level: 2, bells: 10 },
      { level: 3, bells: 20 },
    ]
    expect(nextLevel(levels, 1)?.bells).toBe(10)
    expect(nextLevel(levels, 3)).toBeNull()
  })
})

describe('Тоша walking along', () => {
  it('stands behind and to the side, never in front', () => {
    const s = { x: 0, z: 0 }
    expect(followSpot({ x: 5.5, z: 5.5, rotY: 0 }, () => true, 1.4, s)).toBe(true)
    expect(s.z).toBeLessThan(5.5) // facing +z: she is behind
    expect(Math.hypot(s.x - 5.5, s.z - 5.5)).toBeCloseTo(1.4, 1)
  })

  it('takes another free spot, or none', () => {
    // facing −z, and only the cells in front are free: nowhere to stand
    const onlyInFront = (_x: number, z: number) => z < 5
    const s2 = { x: 0, z: 0 }
    expect(followSpot({ x: 5.5, z: 5.5, rotY: Math.PI }, onlyInFront, 1.4, s2)).toBe(false)
    expect(followSpot({ x: 5.5, z: 5.5, rotY: 0 }, (x) => x < 5, 1.4, s2)).toBe(true)
    expect(Math.floor(s2.x)).toBeLessThan(5)
  })
})

describe('nobody walks through anybody', () => {
  it('steps aside, slides along a shelf, and says when it cannot', () => {
    const a = { x: 1, z: 1 }
    expect(giveWay(a, { x: 1.5, z: 1 }, 0.8, () => true)).toBe(true)
    expect(a.x).toBeCloseTo(0.7)
    const stuck = { x: 1, z: 1 }
    expect(giveWay(stuck, { x: 1.5, z: 1 }, 0.8, () => false)).toBe(false)
    expect(stuck).toEqual({ x: 1, z: 1 })
    const still = { x: 5, z: 5 }
    expect(giveWay(still, { x: 1, z: 1 }, 0.8, () => false)).toBe(true)
  })
})

describe('called from across the shop', () => {
  const p = planShop(0, 0)
  const solid = new Set([...p.shelves, ...p.tables, ...p.counter, ...p.props].map((c) => `${c.x},${c.z}`))
  const free = (x: number, z: number) => x > 0 && z > 0 && x < SHOP_W - 1 && z < SHOP_D - 1 && !solid.has(`${x},${z}`)

  it('Тоша comes round the counters to a place beside the player', () => {
    for (const [player, tosha] of [
      [
        { x: 5, z: 4.5 },
        { x: 6.5, z: 8.5 },
      ],
      [
        { x: 5.5, z: 2.5 },
        { x: 6.5, z: 7.5 },
      ],
      [
        { x: 2.6, z: 5.5 },
        { x: 9.4, z: 4.2 },
      ],
    ] as const) {
      const way = wayTo(tosha, player, free, 0.8, 1.65)!
      expect(way.every((c) => free(c.x, c.z))).toBe(true)
      const end = way.at(-1)!
      const far = Math.hypot(end.x + 0.5 - player.x, end.z + 0.5 - player.z)
      expect(far).toBeGreaterThanOrEqual(0.8)
      expect(far).toBeLessThanOrEqual(1.65)
    }
  })

  it('goes behind the till when the player stands before it, and not past them', () => {
    const stand = { x: 0, z: 0 }
    for (const [x, tosha] of [
      [4.9, { x: 6.3, z: 4.5 }],
      [7.2, { x: 5.8, z: 4.5 }],
      [5.5, { x: 6.5, z: 8.5 }],
    ] as const) {
      expect(post(p, { x, z: 4.5 }, stand)).toBe(true)
      const way = wayTo(tosha, stand, (u, v) => free(u, v) && (u !== Math.floor(x) || v !== 4), 0, 0.75)!
      const end = way.at(-1)!
      expect(end.z).toBe(2)
      expect(Math.abs(end.x + 0.5 - x)).toBeLessThanOrEqual(0.75)
      expect(way.some((c) => c.x === Math.floor(x) && c.z === 4)).toBe(false)
    }
    for (const at of [
      { x: 3.5, z: 4.5 },
      { x: 8.5, z: 4.5 },
      { x: 6, z: 7.5 },
      { x: 6, z: 2.5 },
    ])
      expect(post(p, at, stand)).toBe(false)
  })

  it('stays where she is when there is no way', () => {
    expect(wayTo({ x: 6.5, z: 8.5 }, { x: 5, z: 4.5 }, (x, z) => free(x, z) && z > 7, 0.8, 1.65)).toBeNull()
  })
})

describe('the shop floor plan', () => {
  const p = planShop(100, 200)
  const key = (c: { x: number; z: number }) => `${c.x - 100},${c.z - 200}`
  const solid = [...p.shelves, ...p.tables, ...p.counter, ...p.props].map(key)

  it('has 26 places for goods, the first 22 where they always were', () => {
    const goods = [...p.shelves, ...p.tables].map(key)
    expect(goods).toHaveLength(26)
    const before: string[] = []
    for (let z = 2; z <= 7; z++) before.push(`1,${z}`, `10,${z}`)
    for (const x of [1, 2, 3, 8, 9, 10]) before.push(`${x},1`)
    for (const x of [4, 5, 6, 7]) before.push(`${x},5`)
    expect(goods.slice(0, 22)).toEqual(before)
  })

  it('keeps furniture apart, and the counter a row nearer the door', () => {
    expect(new Set(solid).size).toBe(solid.length)
    expect(p.counter.map(key)).toEqual(['4,3', '5,3', '6,3', '7,3'])
  })

  it('lets one walk from the door up to every good and the counter', () => {
    const blocked = new Set(solid)
    const start = `${SHOP_W / 2},${SHOP_D - 2}`
    const seen = new Set([start])
    const around = (k: string) => {
      const [x, z] = k.split(',').map(Number) as [number, number]
      return [`${x + 1},${z}`, `${x - 1},${z}`, `${x},${z + 1}`, `${x},${z - 1}`]
    }
    for (const k of seen)
      for (const n of around(k)) {
        const [x, z] = n.split(',').map(Number) as [number, number]
        if (x > 0 && z > 0 && x < SHOP_W - 1 && z < SHOP_D - 1 && !blocked.has(n)) seen.add(n)
      }
    const corners = new Set(['1,1', '10,1']) // reached across the corner, as before
    const missed = [...p.shelves, ...p.tables, ...p.counter].map(key).filter((c) => !corners.has(c) && !around(c).some((n) => seen.has(n)))
    expect(missed).toEqual([])
  })
})

describe('how goods are shown', () => {
  const rules = (JSON5.parse(repoText('content/shop/shop.display.json5')) as { entries: unknown[] }).entries
    .map((e) => ShowSchema.parse(e))
    .sort((a, b) => a.order - b.order)
  const named = (tags: string[], size: [number, number, number] | null) => ruleFor(rules, tags, size)?.id

  it('by what they are, flat things apart', () => {
    expect(named(['garden:seeds'], [0.3, 0.4, 0.2])).toBe('shop:show_flower_seeds')
    expect(named(['house:finishes', 'house:wallpapers'], null)).toBe('shop:show_wallpaper')
    expect(named(['landscaping:paths'], null)).toBe('shop:show_path')
    expect(named(['decor:pieces'], [1, 0.06, 1])).toBe('shop:show_flat')
    expect(named(['decor:pieces'], [1, 1.1, 1])).toBe('shop:show_thing')
  })

  it('made to fit, standing on their lowest point', () => {
    expect(fit([2, 1, 1], 0, [0.6, 0.7, 0.6], 1.3)).toEqual({ scale: 0.3, lift: 0 })
    expect(fit([0.2, 0.2, 0.2], 0, [0.6, 0.7, 0.6], 1.3).scale).toBe(1.3)
    // a card stood on its edge: half of its depth hung below its middle
    const card = fit([1, 0, 0.5], Math.PI / 2, [1, 1, 1], 1)
    expect(card.scale).toBeCloseTo(1)
    expect(card.lift).toBeCloseTo(0.25)
  })
})

describe('the dressing of the room', () => {
  const read = (file: string) => JSON5.parse(repoText(file)) as unknown
  // where each thing of the pack lies, from the .glb itself (blocks, from where it stands)
  const glb = readFileSync(repoPath('content/shop/models/market.glb'))
  const doc = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8')) as {
    nodes: Array<{ name: string; mesh: number; translation: number[]; scale: number[] }>
    meshes: Array<{ primitives: Array<{ attributes: { POSITION: number } }> }>
    accessors: Array<{ max: number[] }>
  }
  const spans = new Map(
    doc.nodes.map((n) => {
      const top = doc.accessors[doc.meshes[n.mesh]!.primitives[0]!.attributes.POSITION]!.max
      return [`shop:${n.name}`, { lo: n.translation, hi: n.translation.map((v, i) => v + (top[i]! / 65535) * n.scale[i]!) }]
    }),
  )
  const things = (read('content/shop/rooms.dressing.json5') as { entries: unknown[] }).entries.map((e) => DressingSchema.parse(e))
  /** The box each thing takes up: x0, x1, y0, y1, z0, z1. */
  const boxes = things.flatMap((t) =>
    t.at.map((spot) => {
      const m = spans.get(t.model)
      if (!m) throw new Error(`not in the pack: ${t.model}`)
      const p = dressingPlace({ w: SHOP_W, d: SHOP_D }, t.wall, spot as [number, number, number, number?, number?])
      const c = Math.cos(p.rotY) * p.scale
      const k = Math.sin(p.rotY) * p.scale
      const ends = [m.lo, m.hi]
      const xs = ends.flatMap((a) => ends.map((b) => p.x + a[0]! * c + b[2]! * k))
      const zs = ends.flatMap((a) => ends.map((b) => p.z - a[0]! * k + b[2]! * c))
      return { t, box: [Math.min(...xs), Math.max(...xs), p.y + m.lo[1]! * p.scale, p.y + m.hi[1]! * p.scale, Math.min(...zs), Math.max(...zs)] as const }
    }),
  )
  const meets = (a: readonly number[], b: readonly number[]) => [0, 2, 4].every((i) => Math.min(a[i + 1]!, b[i + 1]!) - Math.max(a[i]!, b[i]!) > 0.02)
  const p = planShop(0, 0)

  it('leaves the goods their place, the tall ones too', () => {
    const over: string[] = []
    for (const { t, box } of boxes)
      for (const c of [...p.shelves, ...p.tables]) {
        const at = goodSpot(p, c)
        if (meets(box, [at.x - 0.16, at.x + 0.16, at.y + 0.03, at.y + 0.8, at.z - 0.16, at.z + 0.16])) over.push(`${t.id} over ${c.x},${c.z}`)
      }
    expect(over).toEqual([])
  })

  it('keeps out of the way and inside the room', () => {
    const solid = new Set([...p.shelves, ...p.tables, ...p.counter, ...p.props].map((c) => `${c.x},${c.z}`))
    const wrong: string[] = []
    for (const { t, box } of boxes) {
      const at = `${t.id} ${box.map((v) => v.toFixed(2)).join()}`
      if (box[0] < 0.97 || box[1] > SHOP_W - 0.97 || box[4] < 0.97 || box[5] > SHOP_D - 0.97 || box[3] > Config.parse({}).wallHeight + 0.01)
        wrong.push(`out: ${at}`)
      if (t.flat) continue
      for (let x = 1; x < SHOP_W - 1; x++)
        for (let z = 1; z < SHOP_D - 1; z++)
          if (!solid.has(`${x},${z}`) && meets(box, [x + 0.04, x + 0.96, 0, 1.5, z + 0.04, z + 0.96])) wrong.push(`in ${x},${z}: ${at}`)
    }
    expect(wrong).toEqual([])
  })

  it('grows with every level, and nothing invisible stands in the way on any', () => {
    const count = [1, 2, 3, 4, 5].map((l) => dressingAt(things, 'shop:room', l).reduce((n, t) => n + t.at.length, 0))
    for (let i = 1; i < 5; i++) expect(count[i], `level ${i + 1}`).toBeGreaterThan(count[i - 1]!)
    expect(dressingAt(things, 'shop:room', 5)).toHaveLength(things.length)
    const first = boxes.filter(({ t }) => t.level === 1 && !t.flat)
    const bare = p.props.filter((c) => !first.some(({ box }) => meets(box, [c.x, c.x + 1, 0, 1, c.z, c.z + 1])))
    expect(bare).toEqual([])
  })

  it('hangs on shelves and rails that are there by then', () => {
    const boards = boxes.filter(({ t }) => t.model === 'shop:board')
    const onAir = boxes.filter(
      ({ t, box }) =>
        ['shop:jars_big', 'shop:tins_stack', 'shop:hamper', 'shop:crockery', 'shop:loaves_row', 'shop:loaves_row2'].includes(t.model) &&
        !t.id.startsWith('shop:cabinet') &&
        !boards.some((b) => b.t.wall === t.wall && b.t.level <= t.level && meets(b.box, [box[0], box[1], box[2] - 0.1, box[2] + 0.1, box[4], box[5]])),
    )
    expect(onAir.map(({ t }) => t.id)).toEqual([])
  })
})
