import { it, expect, vi, afterEach } from 'vitest'
import { fakeGame, nothing } from '../../helpers/fakeApi'
import items from '../../../src/plugins/items'
import ladder from '../../../src/plugins/ladder'
import garden from '../../../src/plugins/garden'
import landscaping from '../../../src/plugins/landscaping'
import type { Services } from '../../../src/sdk'
import JSON5 from 'json5'
import { readFileSync } from 'node:fs'
const finish = { quality: 'mythical', color: '#df795e' } as const
afterEach(() => vi.unstubAllGlobals())
function setup() {
  const g = fakeGame()
  Object.assign(g.api.interiors as object, { outdoors: true })
  Object.assign(g.api.world as object, { surfaceY: (x: number) => (x === 11 ? 7 : 5), setBlock: () => true })
  g.load(items)
  const p = g.player(20),
    inv = (g.services as unknown as Services)['items:inventory']
  function equip(id: string) {
    inv.give(p, id, 1, { quiet: true, finish })
    inv.give(p, id, 1, { quiet: true })
    inv.equip(p, 0)
    return { actor: p, x: 11, z: 10, y: 6, held: id }
  }
  return { g, p, inv, equip }
}
for (const collapse of [true, false])
  it('returns the exact dyed ladder on ' + (collapse ? 'collapse' : 'pickup'), () => {
    const { g, p, equip } = setup()
    g.load(ladder)
    const id = 'ladder:standing'
    g.items({ id, stack: 5 })
    g.act('ladder:set', equip(id))
    const target = [...g.entities].find((e) => e.ladder)!
    expect(target.model?.finish).toEqual(finish)
    expect(p.inventory!.slots[0]).toBeNull()
    if (collapse) {
      Object.assign(g.api.world as object, { surfaceY: () => 5 })
      g.events.emit('world:blockChanged', { x: 11, z: 10 } as never)
      expect([...g.entities].find((e) => e.item)?.item?.finish).toEqual(finish)
    } else {
      g.act('ladder:take', { actor: p, target })
      expect(p.inventory!.slots[0]?.finish).toEqual(finish)
    }
  })
function register(g: ReturnType<typeof fakeGame>, path: string) {
  const file = JSON5.parse(readFileSync('content/' + path + '.json5', 'utf8'))
  const name = path.split('/')[1]!.replace('.', ':')
  for (const x of Array.isArray(file.entries) ? file.entries : file) g.registry(name).register(x, 'test')
  g.events.emit('content:loaded', {} as never)
}
it('preserves the finish of a planted and picked flower', () => {
  const { g, p, equip } = setup()
  g.load(garden)
  register(g, 'garden/garden.species')
  const id = g.registry('items').tagged('#garden:flowers')[0]!.id
  g.act('garden:plant_flower', equip(id))
  const target = [...g.entities].find((e) => e.flower)!
  expect(target.flower?.finish).toEqual(finish)
  g.act('garden:pick', { actor: p, target })
  expect(p.inventory!.slots[0]?.finish).toEqual(finish)
})
it('restores dye on path removal after reload', () => {
  vi.stubGlobal('document', nothing)
  const { g, p, equip } = setup()
  let saved!: { save: () => unknown; load: (data: unknown) => void }
  g.api.save = { register: (s: typeof saved) => (saved = s) }
  g.load(landscaping)
  register(g, 'landscaping/landscaping.paths')
  const path = g.registry('landscaping:paths').all()[0]! as { id: string; block: string }
  const ctx = equip(path.id)
  g.act('landscaping:pave', { ...ctx, block: 'core:grass' })
  const snapshot = structuredClone(saved.save())
  saved.load({ under: [], mode: 'raise' })
  saved.load(snapshot)
  g.act('landscaping:unpave', { ...ctx, block: path.block })
  expect(p.inventory!.slots[0]?.finish).toEqual(finish)
})
