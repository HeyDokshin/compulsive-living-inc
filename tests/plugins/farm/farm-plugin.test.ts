/** The real farm plugin with a crop that is not its own: a mod's names, a pace of its own, a rule of its own. */
import { expect, it } from 'vitest'
import farm from '../../../src/plugins/farm'
import { fakeGame } from '../../helpers/fakeApi'

function island() {
  const g = fakeGame()
  const looks = new Map<object, string>()
  Object.assign(g.api, { render: { views: { setModel: (e: object, m: { ref: string }) => void looks.set(e, m.ref) } } })
  g.registry('farm:crops').register(
    { id: 'farm:carrot', short: 'carrot', seasons: ['summer'], stageDays: [1, 1, 2], yield: [2, 2], price: 60 } as never,
    'test',
  )
  g.registry('farm:crops').register(
    { id: 'mymod:moonroot', seasons: ['winter'], stageDays: [1, 1, 1, 1, 1], stages: ['mymod:bud'], yield: [1, 1], price: 300 } as never,
    'test',
  )
  g.load(farm)
  const sow = (crop: string) => g.spawn({ crop: { crop, stage: 0, days: 0, watered: -1 }, transform: { x: 5.5, y: 4, z: 5.5, rotY: 0 } } as never)
  return { g, looks, sow }
}

it("a crop's items and models are named after its own id, whoever's it is", () => {
  const { g, looks, sow } = island()
  const items = g.registry('items')
  expect(['farm:carrot', 'farm:seeds_carrot', 'mymod:moonroot', 'mymod:seeds_moonroot'].filter((id) => !items.has(id))).toEqual([])
  const root = sow('mymod:moonroot')
  const stage = (n: number) => {
    Object.assign(root.crop!, { stage: n })
    g.events.emit('plugin:loaded', { id: 'farm' } as never)
    return looks.get(root)
  }
  // its own first stage, then the farm's three spread over its five, then its own ripe plant
  expect([0, 1, 2, 3, 4, 5].map(stage)).toEqual(['mymod:bud', 'farm:mound', 'farm:sprout', 'farm:sprout', 'farm:young', 'mymod:plant_moonroot'])
})

it("a crop with a rule of its own grows by it: a mod's hook answers for its crop and leaves the others alone", () => {
  const { g, sow } = island()
  // grows on any night, dry or not, in any season
  g.hooks.tap('farm:grows' as never, ((good: boolean, ctx: { crop: { id: string } }) => (ctx.crop.id === 'mymod:moonroot' ? true : good)) as never)
  const root = sow('mymod:moonroot')
  const carrot = sow('farm:carrot')
  for (let day = 101; day <= 105; day++) g.day(day)
  expect(root.crop).toMatchObject({ stage: 5 })
  // (the carrot was never watered: the usual rule holds for it)
  expect(carrot.crop).toMatchObject({ stage: 0 })
  g.day(106)
  expect(root.crop).toMatchObject({ stage: 5 })
})
