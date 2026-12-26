/** Placement on whole islands as the terrain plugin makes them: buildings, a tower on its cape and a hundred things. */
import { describe, expect, it } from 'vitest'
import { Entities } from '../../src/engine/ecs/Entities'
import { EventBus } from '../../src/engine/events/EventBus'
import { Hooks } from '../../src/engine/events/Hooks'
import { Registry } from '../../src/engine/registry/Registry'
import type { BlockDef, Entity, GameEvents, GameHooks, PrefabDef } from '../../src/engine/types'
import { Placement, type SiteSpec } from '../../src/engine/world/Placement'
import { PlaceFinder } from '../../src/engine/world/places'
import { nearDrop, type SiteRules } from '../../src/engine/world/siteRules'
import { VoxelWorld } from '../../src/engine/world/VoxelWorld'
import { generateWorld, type WorldGenStep } from '../../src/engine/world/WorldGen'
import { Config, STEPS } from '../../src/plugins/terrain/gen'

const rules: SiteRules = { clearance: 1, edge: 1, step: 1 }
/** The level the ground of an island stands at; the sea fills the layer under it. */
const GROUND = 8

const cfg = Config.parse({})
const steps: WorldGenStep[] = STEPS.map(({ run, ...s }) => ({ ...s, run: (c) => run(c, cfg) }))

async function island(seed: number) {
  const world = new VoxelWorld()
  await generateWorld(world, steps, { seed, chunksX: 8, chunksZ: 8, height: 32, ground: GROUND })
  const blocks = new Registry<BlockDef>('blocks')
  for (const id of ['grass', 'sand', 'dirt', 'cliff', 'stone', 'planks', 'water'])
    blocks.register({ id: `core:${id}`, solid: id !== 'water', tags: id === 'water' ? ['core:liquid'] : ['core:ground'] } as BlockDef, 'core')
  const events = new EventBus<GameEvents>()
  const hooks = new Hooks<GameHooks>()
  const entities = new Entities(new Registry<PrefabDef>('prefabs'), events, hooks)
  const placement = new Placement(
    world,
    blocks,
    entities,
    hooks,
    () => ({ ...rules, relax: ['edge', 'clearance'] }),
    () => null,
  )
  placement.mark('player', 'body')
  return { world, entities, placement }
}

it('no building is looked a place for on kept cells while there is room elsewhere; a thing, and the player’s own building, may stand there', async () => {
  const { placement } = await island(3)
  const mid = { x: 64, z: 64 }
  const spec: SiteSpec = { w: 4, d: 4, ground: ['core:grass'] }
  const at = placement.find(mid, spec)!
  placement.keep('t', (x, z) => Math.abs(x - at.x) < 9 && Math.abs(z - at.z) < 9)
  const other = placement.find(mid, spec)!
  expect(Math.max(Math.abs(other.x - at.x), Math.abs(other.z - at.z))).toBeGreaterThanOrEqual(6)
  expect(placement.fits(at.x, at.z, spec)).toBe(at.y)
  expect(placement.find({ x: at.x, z: at.z }, { ground: ['core:grass'] })).toMatchObject({ x: at.x, z: at.z })
  // with no room anywhere else it goes there after all
  placement.keep('t', () => true)
  expect(placement.find(mid, spec)).toEqual(at)
  placement.keep('t', null)
  expect(placement.find(mid, spec)).toEqual(at)
})

/** Settle an island the way the game does: buildings, then a hundred things wherever they fit. */
async function settle(seed: number) {
  const { world, entities, placement } = await island(seed)
  const mid = { x: world.sizeX / 2, z: world.sizeZ / 2 }
  entities.spawn({ transform: { x: mid.x + 0.5, y: GROUND, z: mid.z + 0.5, rotY: 0 }, player: {} } as unknown as Entity)
  const built: Array<{ x: number; y: number; z: number; w: number; d: number }> = []
  const build = (w: number, d: number, near: { x: number; z: number }, spec: SiteSpec = {}) => {
    const at = placement.find(near, { w, d, front: 1, ground: ['core:grass'], ...spec })
    if (!at) throw new Error(`seed ${seed}: no site for a ${w} × ${d} building near ${near.x}, ${near.z}`)
    entities.spawn({ transform: { x: at.x + w / 2, y: at.y, z: at.z + d / 2, rotY: 0 }, blocker: { w, d, h: 4 } } as Entity)
    built.push({ x: at.x, y: at.y, z: at.z, w, d })
  }
  build(5, 5, mid)
  build(3, 2, mid, { apart: 3 })
  build(4, 4, mid)
  for (let i = 0; i < 8; i++) build(3, 3, { x: mid.x + i * 5 - 20, z: mid.z - 8 })
  // the lighthouse on its cape
  const stand = (x: number, z: number) => placement.fits(x, z, { anywhere: true })
  const inside = (x: number, z: number) => x >= 0 && z >= 0 && x < world.sizeX && z < world.sizeZ
  const wet = (x: number, z: number) => !inside(x, z) || world.getId(x, GROUND - 1, z) === 'core:water'
  const finder = new PlaceFinder(
    {
      sizeX: world.sizeX,
      sizeZ: world.sizeZ,
      land: (x, z) => (inside(x, z) ? stand(x, z) : null),
      water: (x, z) => (wet(x, z) ? 'sea' : null),
      sand: () => false,
    },
    seed,
    2,
  )
  const tower = { w: 3, d: 3, front: 1 }
  const cape = finder.rank('cape').find((p) => placement.fits(p.x - 1, p.z - 1, tower) !== null)
  if (!cape) throw new Error(`seed ${seed}: no cape a tower fits on`)
  entities.spawn({ transform: { x: cape.x + 0.5, y: GROUND, z: cape.z + 0.5, rotY: 0 }, blocker: { w: 3, d: 3, h: 6 } } as Entity)
  built.push({ x: cape.x - 1, y: GROUND, z: cape.z - 1, w: 3, d: 3 })
  const things: Array<{ x: number; z: number }> = []
  let s = seed >>> 0
  const rand = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
  for (let i = 0; i < 6000 && things.length < 100; i++) {
    const x = Math.floor(rand() * world.sizeX)
    const z = Math.floor(rand() * world.sizeZ)
    const y = placement.fits(x, z)
    if (y === null) continue
    entities.spawn({ transform: { x: x + 0.5, y, z: z + 0.5, rotY: 0 }, blocker: { w: 1, d: 1, h: 2 } } as Entity)
    things.push({ x, z })
  }
  return { world, entities, placement, built, things }
}

describe('placement on generated islands', () => {
  for (const seed of [1, 7, 42, 12345, 777, 20260101])
    it(`seed ${seed}: no rule broken`, async () => {
      const { world, built, things } = await settle(seed)
      expect(things.length).toBe(100)
      // every building on the ground level
      expect(built.filter((b) => b.y !== GROUND)).toEqual([])
      const height = (x: number, z: number) => {
        let y = world.height - 1
        while (y >= 0 && ['air', 'core:water'].includes(world.getId(x, y, z))) y--
        return world.getId(x, y + 1, z) === 'core:water' ? -1 : y + 1
      }
      const owner = new Map<string, number>()
      built.forEach((b, n) => {
        for (let z = b.z - 1; z <= b.z + b.d; z++) for (let x = b.x - 1; x <= b.x + b.w; x++) expect(height(x, z)).toBe(height(b.x, b.z)) // level, dry, off the edges
        for (let z = b.z; z < b.z + b.d; z++) for (let x = b.x; x < b.x + b.w; x++) owner.set(`${x},${z}`, n)
      })
      const all = new Set(things.map((p) => `${p.x},${p.z}`))
      expect(all.size).toBe(things.length)
      built.forEach((b, n) => {
        for (let z = b.z - 1; z <= b.z + b.d; z++)
          for (let x = b.x - 1; x <= b.x + b.w; x++) {
            expect(all.has(`${x},${z}`)).toBe(false)
            expect(owner.get(`${x},${z}`) ?? n).toBe(n)
          }
      })
      for (const p of things) expect(nearDrop(height, p.x, p.z, 1)).toBe(false)
    })

  it('is the same every time', async () => {
    const a = await settle(42)
    const b = await settle(42)
    expect(b.built).toEqual(a.built)
    expect(b.things).toEqual(a.things)
  })

  it('finds a place on a tiny island, and only lets go of what it must', async () => {
    const { world, placement, entities } = await island(1)
    world.reset(1, 1, 32)
    for (let z = 4; z < 8; z++) for (let x = 4; x < 8; x++) world.setId(x, GROUND - 1, z, 'core:grass')
    expect(placement.fits(4, 4, { w: 3, d: 3 })).toBeNull()
    const at = placement.find({ x: 5, z: 5 }, { w: 3, d: 3 })
    expect(at).not.toBeNull()
    entities.spawn({ transform: { x: at!.x + 1.5, y: GROUND, z: at!.z + 1.5, rotY: 0 }, blocker: { w: 3, d: 3 } } as Entity)
    expect(placement.find({ x: 5, z: 5 }, { w: 2, d: 2 })).toBeNull() // nothing goes inside it, ever
  })

  it('sees ground that changed and things that came and went', async () => {
    const { world, placement, entities } = await island(1)
    const at = placement.find({ x: 64, z: 64 })!
    const rock = entities.spawn({ transform: { x: at.x + 0.5, y: at.y, z: at.z + 0.5, rotY: 0 }, blocker: {} } as Entity)
    expect(placement.fits(at.x, at.z)).toBeNull()
    entities.despawn(rock)
    expect(placement.fits(at.x, at.z)).toBe(at.y)
    world.setId(at.x, at.y, at.z, 'core:grass')
    expect(placement.fits(at.x, at.z)).toBeNull() // a bump: edges all round
    expect(placement.fits(at.x, at.z, { anywhere: true })).toBe(at.y + 1)
  })
})
