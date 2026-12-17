import { readFileSync } from 'node:fs'
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import { dressingPlace, DressingSchema, wallIsCut } from '../src/plugins/shop/dressing'
import { planShop, SHOP_D, SHOP_W } from '../src/plugins/shop/layout'
import { followSpot, giveWay, nextLevel, shelfCount } from '../src/plugins/shop/levels'

describe('shop levels', () => {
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

describe('the dressing of the room', () => {
  const read = (file: string) => JSON5.parse(readFileSync(file, 'utf8')) as unknown
  const models = new Map([...(read('content/shop/models.json5') as Model[]), ...(read('content/decor/models.json5') as Model[])].map((m) => [m.id, m]))
  interface Model {
    id: string
    scale: number
    layers?: string[][]
  }
  const things = (read('content/shop/shop.dressing.json5') as { entries: unknown[] }).entries.map((e) => DressingSchema.parse(e))
  /** The box each thing takes up: x0, x1, y0, y1, z0, z1. */
  const boxes = things.flatMap((t) =>
    t.at.map((spot) => {
      const m = models.get(t.model)
      if (!m?.layers) throw new Error(`no layers: ${t.model}`)
      const p = dressingPlace(t.wall, spot as [number, number, number, number?, number?])
      const s = m.scale * p.scale
      const w = (m.layers[0]![0]!.length * s) / 2
      const d = (m.layers[0]!.length * s) / 2
      const c = Math.abs(Math.cos(p.rotY))
      const k = Math.abs(Math.sin(p.rotY))
      const hx = w * c + d * k
      const hz = w * k + d * c
      return { t, box: [p.x - hx, p.x + hx, p.y, p.y + m.layers.length * s, p.z - hz, p.z + hz] as const }
    }),
  )
  const meets = (a: readonly number[], b: readonly number[]) => [0, 2, 4].every((i) => Math.min(a[i + 1]!, b[i + 1]!) - Math.max(a[i]!, b[i]!) > 0.02)
  const p = planShop(0, 0)

  it('leaves the goods their place, the tall ones too', () => {
    for (const { t, box } of boxes)
      for (const c of [...p.shelves, ...p.tables]) {
        const good = [c.x + 0.15, c.x + 0.85, 1, 2.3, c.z + 0.15, c.z + 0.85]
        expect(meets(box, good), `${t.id} over ${c.x},${c.z}`).toBe(false)
      }
  })

  it('keeps out of the way and inside the room', () => {
    const solid = new Set([...p.shelves, ...p.tables, ...p.counter, ...p.props].map((c) => `${c.x},${c.z}`))
    for (const { t, box } of boxes) {
      expect(box[0] >= 0.98 && box[1] <= SHOP_W - 0.98 && box[4] >= 0.98 && box[5] <= SHOP_D - 0.98 && box[3] < 4, `${t.id} ${box.join()}`).toBe(true)
      if (t.flat) continue
      for (let x = 1; x < SHOP_W - 1; x++)
        for (let z = 1; z < SHOP_D - 1; z++) if (!solid.has(`${x},${z}`)) expect(meets(box, [x, x + 1, 0, 1.5, z, z + 1]), `${t.id} in ${x},${z}`).toBe(false)
    }
  })

  it('goes out of sight with the wall it hangs on', () => {
    // the usual view, from the south-east: the south and east walls are low
    expect((['north', 'west', 'south', 'east'] as const).map((w) => wallIsCut(w, 45))).toEqual([false, false, true, true])
    expect((['north', 'west', 'south', 'east'] as const).map((w) => wallIsCut(w, 225))).toEqual([true, true, false, false])
  })
})
