/** The goods on show in Тоша's shop: what their slates are from behind, and how high each of them reaches. */
import * as THREE from 'three'
import { beforeEach, expect, it, vi } from 'vitest'
import { Display } from '../../../src/plugins/shop/display'
import { heightsOf, planShop, reaches, COUNTER_TOP, goodSpot } from '../../../src/plugins/shop/layout'
import { ShowSchema, type ShowDef } from '../../../src/plugins/shop/showing'
import type { PluginApi } from '../../../src/sdk'

/** What was written on the canvas, and where. */
const written: { text: string; x: number; y: number }[] = []
const canvas = { width: 0, height: 0, getContext: () => pen }
const pen = new Proxy({} as Record<string, unknown>, {
  get: (_, k) => (k === 'fillText' ? (text: string, x: number, y: number) => void written.push({ text, x, y }) : () => {}),
  set: () => true,
})
beforeEach(() => {
  vi.stubGlobal('document', { createElement: () => canvas, body: {} })
  vi.stubGlobal('getComputedStyle', () => ({ fontFamily: '' }))
  vi.stubGlobal('Image', function () {})
})

/** A crate (a block a side), a lantern (thin, of a block and a half) and seeds in a box, each shown by its rule. */
const SIZES: Record<string, [number, number, number]> = { 't:crate': [16, 16, 16], 't:lantern': [4, 24, 4], 'shop:show_packets': [8, 7, 4] }
const ITEMS: Record<string, object> = {
  't:crate': { id: 't:crate', model: 't:crate' },
  't:lantern': { id: 't:lantern', model: 't:lantern' },
  't:seeds': { id: 't:seeds', tags: ['garden:seeds'] },
}
const RULES = [
  { id: 't:packets', tag: '#garden:seeds', as: 'packets', order: 1 },
  { id: 't:thing', as: 'thing', stand: 't:stump', top: 0.07, size: [0.74, 0.86, 0.7], most: 1.5, order: 2 },
].map((r) => ShowSchema.parse(r)) as ShowDef[]

const api = {
  registry: () => ({ get: (id: string) => ITEMS[id] }),
  ui: { itemIcon: () => new Promise(() => {}) },
  render: {
    three: THREE,
    stylize: <T>(m: T) => m,
    models: {
      info: (id: string) => Promise.resolve(SIZES[id] ? { size: SIZES[id], pivot: [SIZES[id][0] / 2, 0, SIZES[id][2] / 2], scale: 1 / 16 } : null),
      voxel: () => new THREE.Group(),
      still: () => new THREE.Group(),
    },
  },
} as unknown as PluginApi

const plan = planShop(0, 0)
const cells = [2, 3, 4].map((z) => plan.shelves.find((c) => c.x === 1 && c.z === z)!)

async function shown() {
  written.length = 0
  const display = new Display(api, { all: () => RULES } as never)
  const bulks = (await display.show(['t:crate', 't:lantern', 't:seeds'].map((id, i) => ({ good: { id, price: 700 + i }, at: goodSpot(plan, cells[i]!) }))))!
  return { display, bulks }
}

it('no price is read from behind: the back of a slate is a slate nothing is written on', async () => {
  const { display } = await shown()
  const sheets = display.object.children.filter((o): o is THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial> => o instanceof THREE.Mesh)
  // (one draw for them all)
  expect(sheets).toHaveLength(1)
  const { geometry: g, material } = sheets[0]!
  expect(material.side).toBe(THREE.FrontSide)
  expect(written.map((w) => w.text)).toEqual(['700', '701', '702'])
  const [pos, nor, uv, index] = [g.getAttribute('position'), g.getAttribute('normal'), g.getAttribute('uv'), g.getIndex()!]
  const [a, b, c, n] = Array.from({ length: 4 }, () => new THREE.Vector3()) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3]
  const sides = { front: 0, back: 0 }
  for (let i = 0; i < index.count; i += 6) {
    const at = Array.from({ length: 6 }, (_, k) => index.getX(i + k))
    ;[a, b, c].forEach((v, k) => v.fromBufferAttribute(pos, at[k]!))
    n.fromBufferAttribute(nor, at[0]!)
    // what the card takes for its face is where its light comes from
    expect(b.clone().sub(a).cross(c.clone().sub(a)).normalize().dot(n)).toBeCloseTo(1)
    const [us, vs] = [at.map((k) => uv.getX(k) * canvas.width), at.map((k) => (1 - uv.getY(k)) * canvas.height)]
    const priced = written.some((w) => w.x > Math.min(...us) && w.x < Math.max(...us) && w.y > Math.min(...vs) && w.y < Math.max(...vs))
    // (they look into the room, to +x; the packet's paper has no price on either side)
    if (n.x > 0) sides.front += +priced
    else {
      sides.back++
      expect(priced).toBe(false)
    }
  }
  expect(sides).toEqual({ front: 3, back: 4 })
})

it('tells how much room each good takes, which is how high the shop reaches there', async () => {
  const { bulks } = await shown()
  const known = heightsOf(plan, (c) => bulks[cells.indexOf(c)])
  const at = cells.map((c) => goodSpot(plan, c))
  const over = (i: number, dx: number) => reaches(plan, known, at[i]!.x + dx, at[i]!.z)! - COUNTER_TOP
  // a crate fills its box, a lantern is as high as the box and narrow, a box of seeds is as its model is
  expect(over(0, 0)).toBeCloseTo(0.77)
  expect(over(0, 0.3)).toBeCloseTo(0.77)
  expect(over(1, 0)).toBeCloseTo(0.93)
  expect(over(1, 0.3)).toBeCloseTo(0)
  expect(over(2, 0)).toBeCloseTo(7 / 16)
  // where a good is sold out there is the counter alone
  const empty = plan.shelves.find((c) => c.x === 1 && c.z === 5)!
  expect(reaches(plan, known, empty.x + 0.5, empty.z + 0.5)).toBe(COUNTER_TOP)
})
