/**
 * Proportions (docs/20-visual-rules.md, «Масштаб»): everything is measured from the player's height. Rooms: a door
 * opening is 120 % of the player, a living room's wall about two heights, windows and lamps between table and door top.
 */
import { madeCorners } from '../helpers/made'
import { existsSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Config as Office } from '../../src/plugins/administration'
import { Config as Bugs } from '../../src/plugins/bugs/config'
import { Config as Decor } from '../../src/plugins/decor'
import { Config as House } from '../../src/plugins/house/config'
import { Site as Lighthouse } from '../../src/plugins/lighthouse/site'
import { Config as Nature } from '../../src/plugins/nature/config'
import { Config as Weather } from '../../src/plugins/weather/config'
import { Config as Rooms } from '../../src/plugins/rooms/config'
import { SCONCE } from '../../src/plugins/rooms/shell'
import { HallConfig as Museum } from '../../src/plugins/museum/hallConfig'
import { Config as Shop } from '../../src/plugins/shop'
import { Config as Villagers } from '../../src/plugins/villagers/config'
import { config as Workshops } from '../../src/plugins/workshops'
import { ModelDefSchema } from '../../src/engine/models/defs'
import { boundsOf, buildMade } from '../../src/engine/models/made'
import { repoJson5, repoPath } from '../helpers/content'
import { modelsOf } from '../helpers/models'

type Model = { id: string; scale?: number; skinned?: { height?: number }; mesh?: { size?: number } }
type Pieces = { entries?: Array<{ id: string; model: string; layer?: string }> } | Array<{ id: string; model: string; layer?: string }>

const packs = readdirSync(repoPath('content'))
const models = new Map<string, Model>()
for (const pack of packs) {
  const file = `content/${pack}/models.json5`
  if (existsSync(repoPath(file))) for (const m of repoJson5<Model[]>(file)) models.set(m.id, m)
}
/** The player's height (blocks). */
const H = models.get('player:boy')!.skinned!.height!
/** The top of a table (blocks): a window sill is no lower. */
const TABLE = 0.69

const rooms = Rooms.parse({})
const house = House.parse({})
const walls: Array<[string, number]> = [
  ['the hall of the house', house.wallHeight],
  ['the attic', house.atticWallHeight],
  ['the basement', house.basementWallHeight],
  ['a neighbour’s room', Villagers.parse({}).homeWalls],
  ['a workshop', Workshops.parse({}).wallHeight],
]

/** Public halls: higher than a living room. The shop is one until its dressing is redrawn for three blocks. */
const halls: Array<[string, number]> = [
  ['the museum', Museum.parse({}).wallHeight],
  ['the shop', Shop.parse({}).wallHeight],
]

/** Things that hang on walls, with how high each reaches over where it is hung. */
const hung: Array<[string, number]> = []
for (const pack of packs) {
  const file = `content/${pack}/decor.pieces.json5`
  if (!existsSync(repoPath(file))) continue
  const data = repoJson5<Pieces>(file)
  for (const piece of Array.isArray(data) ? data : (data.entries ?? [])) {
    if (piece.layer !== 'wall') continue
    const model = modelsOf(pack).find((m) => m.id === piece.model)
    const top = model?.made ? boundsOf(buildMade(model.made, { chars: Object.keys(model.palette) })).max[1] : (model?.layers?.length ?? Number.NaN)
    hung.push([piece.id, top * (model?.scale ?? 1)])
  }
}

/** Grown trees as they may look: the longest side of each model (voxels), which for a tree is its height or near it. */
const trees = [...models.values()].filter((m) => m.id.startsWith('nature:tree_')).map((m): [string, number] => [m.id, m.mesh?.size ?? Number.NaN])

/**
 * Buildings one goes into, drawn from files: the box of each model (width × height × depth, in any unit: only the
 * shares matter) and how much of its longest side its door opening takes, both measured on the model
 * (docs/superpowers/specs/2026-12-24-proportions-design.md, part 3). `mesh.size` is that longest side in voxels.
 */
const shop = Shop.parse({})
const office = Office.parse({})
const lighthouse = Lighthouse.parse({})
const buildings: Array<[string, { box: [number, number, number]; door: number; plot: [number, number] }]> = [
  ['shop:stall', { box: [1.9, 1.8, 1.13], door: 0.97 / 4, plot: [shop.width, shop.depth] }],
  ['administration:office', { box: [1.52, 1.9, 1.23], door: 0.8 / 4, plot: [office.width, office.depth] }],
  ['lighthouse:tower', { box: [0.89, 1.9, 0.95], door: 0.77 / 4, plot: [lighthouse.plots.tower[0]!, lighthouse.plots.tower[0]!] }],
]
/** Blocks per unit of a model's box. */
const blocksPer = (id: string, box: [number, number, number]) => {
  const m = models.get(id)!
  return (m.mesh!.size! * (m.scale ?? 1 / 12)) / Math.max(...box)
}

describe('proportions: buildings', () => {
  it.each(buildings)('%s: its door opening is 120 %% of the player', (id, b) => {
    expect(models.get(id)!.mesh!.size! * models.get(id)!.scale! * b.door).toBeCloseTo(H * 1.2, 1)
  })

  it.each(buildings)('%s: stands within its plot', (id, b) => {
    expect(b.box[0] * blocksPer(id, b.box)).toBeLessThanOrEqual(b.plot[0])
    expect(b.box[2] * blocksPer(id, b.box)).toBeLessThanOrEqual(b.plot[1])
  })

  it.each(buildings)('%s: is as high to what flies over it as it is drawn', (id, b) => {
    const high = { 'shop:stall': shop.height, 'administration:office': office.height, 'lighthouse:tower': lighthouse.height }[id]!
    expect(high).toBeGreaterThanOrEqual(b.box[1] * blocksPer(id, b.box))
  })

  it('the ruined lighthouse is as high as the restored one, and its stones lie within its plot', () => {
    const ruin: [number, number, number] = [1.68, 1.9, 1.54]
    expect(models.get('lighthouse:ruin')!.mesh!.size).toBe(models.get('lighthouse:tower')!.mesh!.size)
    expect(ruin[0] * blocksPer('lighthouse:ruin', ruin)).toBeLessThanOrEqual(lighthouse.plots.ruin[0]!)
    expect(lighthouse.height).toBeGreaterThanOrEqual(Math.floor(1.9 * blocksPer('lighthouse:tower', ruin)))
  })
})

describe('proportions: trees', () => {
  const { treeScale, shape } = Nature.parse({})

  it('finds the trees', () => expect(trees.length).toBeGreaterThan(10))

  it.each(trees)('%s: a grown tree stands two and a half to four player heights', (_id, size) => {
    expect((size * treeScale) / H).toBeGreaterThanOrEqual(2.5)
    expect((size * treeScale) / H).toBeLessThanOrEqual(4)
  })

  it('a young tree is taller than the player, a sapling is not', () => {
    const lowest = Math.min(...trees.map(([, size]) => size))
    expect(lowest * treeScale * shape.young).toBeGreaterThan(H)
    expect(models.get('nature:young')!.mesh!.size! / 12).toBeLessThan(H)
  })

  /** Fruit as they hang (the longest side, voxels). */
  const fruit = [...models.values()]
    .filter((m) => m.id.startsWith('nature:fruit_'))
    .map((m): [string, number] => [m.id, Math.max(...madeCorners(ModelDefSchema.parse(m)).size)])

  it('finds the fruit', () => expect(fruit.length).toBeGreaterThan(12))

  it.each(fruit)('%s: a fruit on a branch is between a fist and half a head', (_id, size) => {
    expect((size * treeScale) / H).toBeGreaterThanOrEqual(0.15)
    expect((size * treeScale) / H).toBeLessThanOrEqual(0.25)
  })

  it('fruit hang where a shaken tree drops them from: above the head', () => {
    expect(shape.crown * treeScale).toBeGreaterThan(H)
  })

  it('bugs on a trunk keep below its crown', () => {
    const { trunkLow, trunkHigh } = Bugs.parse({})
    expect(trunkHigh).toBeLessThan(shape.crown * treeScale)
    expect(trunkLow).toBeLessThan(trunkHigh)
  })

  it('a crown keeps the rain off as far as it reaches, and drips within that', () => {
    const { drip } = Weather.parse({})
    expect(drip.shade).toBeCloseTo(shape.snowReach * treeScale, 1)
    expect(drip.reach).toBeLessThanOrEqual(drip.shade)
    expect(drip.reach).toBeGreaterThanOrEqual(drip.shade / 2)
  })
})

describe('proportions: characters', () => {
  /** What stands so high over a head without making its owner any bigger (blocks): Pip's pompom, Myata's horns, Koritsa's antlers, Lukyan's tuft. */
  const OVER: Record<string, number> = { 'events:pip': 0.15, 'events:myata': 0.13, 'events:koritsa': 0.34, 'workshops:lukyan': 0.09 }
  /** Everyone drawn from a file, with their ears and hats (blocks). */
  const heights = [...models.values()].filter((m) => m.skinned?.height).map((m): [string, number] => [m.id, m.skinned!.height! - (OVER[m.id] ?? 0)])

  it('finds the characters', () => expect(heights.length).toBeGreaterThan(15))

  it.each(heights)('%s: stands level with the others', (_id, height) => {
    expect(height).toBeGreaterThanOrEqual(1.36)
    expect(height).toBeLessThanOrEqual(1.56)
  })
})

describe('proportions: rooms', () => {
  it('the player is as tall as the rule assumes', () => expect(H).toBe(1.4))

  it('a door opening is 120 % of the player', () => expect(rooms.doorTop).toBeCloseTo(H * 1.2, 2))

  it('a window starts at table height and ends near the door top', () => {
    expect(rooms.sill).toBeGreaterThanOrEqual(TABLE)
    expect(rooms.sill).toBeLessThan(H)
    expect(rooms.windowTop).toBeGreaterThanOrEqual(rooms.doorTop)
    expect(rooms.windowTop).toBeLessThanOrEqual(rooms.doorTop + 0.3)
  })

  it('wall lamps hang above the head and under the cornice', () => {
    expect(rooms.lampHeight - SCONCE.below).toBeGreaterThan(H)
    expect(rooms.lampHeight + SCONCE.above).toBeLessThanOrEqual(Math.min(...walls.map(([, h]) => h)) - rooms.cornice)
  })

  // a lamp hangs in the wall cell beside a window, where a picture may hang too
  it.each(hung)('%s hangs clear of a wall lamp', (_id, height) => {
    expect(Decor.parse({}).wallHeight + height).toBeLessThanOrEqual(rooms.lampHeight - SCONCE.below)
  })

  it.each(halls)('%s: a public hall is no higher than three player heights', (_name, height) => {
    expect(height / H).toBeGreaterThan(2.2)
    expect(height / H).toBeLessThanOrEqual(3)
  })

  it.each(walls)('%s: the wall is about two player heights', (_name, height) => {
    expect(height / H).toBeGreaterThanOrEqual(1.9)
    expect(height / H).toBeLessThanOrEqual(2.2)
    expect(height).toBeGreaterThan(rooms.windowTop)
  })

  it('finds the things that hang on walls', () => {
    expect(hung.length).toBeGreaterThan(5)
    expect(hung.filter(([, h]) => !(h > 0))).toEqual([])
  })

  it.each(hung)('%s hangs clear of the cornice of the lowest wall', (_id, height) => {
    const lowest = Math.min(...walls.map(([, h]) => h))
    expect(Decor.parse({}).wallHeight + height).toBeLessThanOrEqual(lowest - rooms.cornice)
  })
})
