import { describe, expect, it } from 'vitest'
import { Entities } from '../../../src/engine/ecs/Entities'
import { EventBus } from '../../../src/engine/events/EventBus'
import { Hooks } from '../../../src/engine/events/Hooks'
import { Registry } from '../../../src/engine/registry/Registry'
import type { BlockDef, Entity, GameEvents, GameHooks, PrefabDef } from '../../../src/engine/types'
import { Placement, type SiteSpec } from '../../../src/engine/world/Placement'
import { faultAt, mainland, nearDrop, NO_GROUND, relaxSteps, ringSearch, Use, type SiteMap, type SiteRules } from '../../../src/engine/world/siteRules'
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'
import { generateWorld, type WorldGenStep } from '../../../src/engine/world/WorldGen'
import { Config, connect, ponds, rivers, shape, surface, voxels } from '../../../src/plugins/terrain/gen'
import { PlaceFinder } from '../../../src/engine/world/places'

const rules: SiteRules = { clearance: 1, edge: 1, step: 1 }

/** A map drawn in text: `.` ground, `^` a block higher, `~` water, `T` a thing, `B` a building, `P` someone, `w` a weed. */
function draw(...rows: string[]): SiteMap {
  const sizeX = rows[0]!.length
  const sizeZ = rows.length
  const stand = new Int16Array(sizeX * sizeZ)
  const use = new Uint8Array(sizeX * sizeZ)
  rows.forEach((row, z) =>
    [...row].forEach((c, x) => {
      const i = x + z * sizeX
      stand[i] = c === '~' ? NO_GROUND : c === '^' ? 9 : 8
      use[i] = { T: Use.Thing, B: Use.Thing | Use.Building, P: Use.Body, w: Use.Wild }[c] ?? 0
    }),
  )
  return { sizeX, sizeZ, stand, use }
}

describe('placement rules', () => {
  it('gives a building a free ring all round', () => {
    const b = { w: 2, d: 2 }
    expect(faultAt(draw('......', '......', '......', '......', '......', '......'), 2, 2, b, rules)).toBeNull()
    for (const [x, z] of [
      [1, 1],
      [4, 4],
      [1, 3],
      [2, 4],
    ]) {
      const rows = Array.from({ length: 6 }, (_, rz) => [...'......'].map((c, rx) => (rx === x && rz === z ? 'T' : c)).join(''))
      expect(faultAt(draw(...rows), 2, 2, b, rules)).toBe('crowded')
    }
    // two cells away is far enough
    expect(faultAt(draw('T.....', '......', '......', '......', '......', '.....T'), 2, 2, b, rules)).toBeNull()
  })

  it('keeps everything out of a building’s ring, but not trees out of each other’s', () => {
    const m = draw('.......', '.......', '..B.T..', '.......', '.......')
    expect(faultAt(m, 3, 3, {}, rules)).toBe('crowded')
    expect(faultAt(m, 5, 2, {}, rules)).toBeNull()
  })

  it('puts nothing inside anything', () => {
    const m = draw('.....', '.TP..', '..w..', '.....', '.....')
    expect(faultAt(m, 1, 1, { anywhere: true }, rules)).toBe('taken')
    expect(faultAt(m, 2, 1, { anywhere: true }, rules)).toBe('taken')
    expect(faultAt(m, 2, 2, {}, rules)).toBe('taken')
    // even with every other rule let go
    expect(faultAt(m, 2, 1, { w: 2, d: 2 }, rules, ['edge', 'clearance'])).toBe('taken')
    // a building takes a weed's place, though
    expect(faultAt(draw('....', '.ww.', '.ww.', '....'), 1, 1, { w: 2, d: 2 }, rules)).toBeNull()
  })

  it('keeps off drops and water, not off the foot of a bank', () => {
    const m = draw('.......', '...^^^^', '...^^^^', '...^^^^', '...^^^^')
    expect(faultAt(m, 3, 3, {}, rules)).toBe('edge')
    expect(faultAt(m, 4, 2, {}, rules)).toBeNull()
    expect(faultAt(m, 2, 3, {}, rules)).toBe(null)
    // diagonally too
    expect(faultAt(draw('...', '.^.', '...'), 1, 1, {}, rules)).toBe('edge')
    const shore = draw('......', '......', '...~~~')
    expect(faultAt(shore, 2, 1, {}, rules)).toBe('edge')
    expect(faultAt(shore, 2, 1, { shore: true }, rules)).toBeNull()
    expect(faultAt(shore, 3, 2, { shore: true, anywhere: true }, rules)).toBe('ground')
    expect(nearDrop((x, z) => shore.stand[x + z * 6] ?? -1, 4, 1, 1)).toBe(true)
  })

  it('wants level ground for a building and its ring', () => {
    const m = draw('.....^', '......', '......', '......', '......', '......')
    expect(faultAt(m, 2, 1, { w: 3, d: 2 }, rules)).toBe('edge') // a bank in the ring
    expect(faultAt(m, 1, 2, { w: 3, d: 2 }, rules)).toBeNull()
    expect(faultAt(m, 3, 0, { w: 3, d: 2 }, rules, ['edge', 'clearance'])).toBe('uneven')
  })

  it('lets rules go in order', () => {
    expect(relaxSteps(['edge', 'clearance'])).toEqual([[], ['edge'], ['edge', 'clearance']])
    const m = draw('~~~~~', '~...~', '~..T~', '~...~', '~~~~~')
    const house = { w: 2, d: 3 }
    expect(faultAt(m, 1, 1, house, rules)).not.toBeNull()
    expect(faultAt(m, 1, 1, house, rules, ['edge'])).toBe('crowded')
    expect(faultAt(m, 1, 1, house, rules, ['edge', 'clearance'])).toBeNull()
  })

  it('looks in rings, nearest first, each cell once', () => {
    const seen: string[] = []
    ringSearch(5, 5, 0, 2, (x, z) => (seen.push(`${x},${z}`), false))
    expect(seen[0]).toBe('5,5')
    expect(seen.length).toBe(25)
    expect(new Set(seen).size).toBe(25)
  })
})

describe('the mainland', () => {
  it('is the biggest part one can walk about', () => {
    const m = draw('....~..', '....~..', '....~..')
    for (let i = 0; i < 3; i++) m.stand[i * 7] = 10 // a wall two blocks high
    expect([...mainland(m, 1)].join('')).toBe('0111000'.repeat(3))
    expect([...mainland(m, 2)].join('')).toBe('1111000'.repeat(3))
  })
})

// --- whole islands --------------------------------------------------------------------------------

const cfg = Config.parse({})
const steps: WorldGenStep[] = [
  { id: 't:shape', order: 100, run: (c) => shape(c, cfg) },
  { id: 't:rivers', order: 200, run: (c) => rivers(c, cfg) },
  { id: 't:ponds', order: 210, run: (c) => ponds(c, cfg) },
  { id: 't:paths', order: 250, run: (c) => connect(c, cfg) },
  { id: 't:surface', order: 300, run: (c) => surface(c, cfg) },
  { id: 't:voxels', order: 400, run: (c) => voxels(c, cfg) },
]

async function island(seed: number) {
  const world = new VoxelWorld()
  await generateWorld(world, steps, { seed, chunksX: 8, chunksZ: 8, height: 32 })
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

/** Settle an island the way the game does: buildings, then a hundred things wherever they fit. */
async function settle(seed: number) {
  const { world, entities, placement } = await island(seed)
  const mid = { x: world.sizeX / 2, z: world.sizeZ / 2 }
  entities.spawn({ transform: { x: mid.x + 0.5, y: 8, z: mid.z + 0.5, rotY: 0 }, player: {} } as unknown as Entity)
  const built: Array<{ x: number; z: number; w: number; d: number }> = []
  const build = (w: number, d: number, near: { x: number; z: number }, spec: SiteSpec = {}) => {
    const at = placement.find(near, { w, d, front: 1, ground: ['core:grass'], ...spec })
    expect(at).not.toBeNull()
    expect(at!.y).toBe(8) // on the ground level
    entities.spawn({ transform: { x: at!.x + w / 2, y: at!.y, z: at!.z + d / 2, rotY: 0 }, blocker: { w, d, h: 4 } } as Entity)
    built.push({ x: at!.x, z: at!.z, w, d })
  }
  build(5, 5, mid)
  build(3, 2, mid, { apart: 3 })
  build(4, 4, mid)
  for (let i = 0; i < 8; i++) build(3, 3, { x: mid.x + i * 5 - 20, z: mid.z - 8 })
  // the lighthouse on its cape
  const stand = (x: number, z: number) => placement.fits(x, z, { anywhere: true })
  const inside = (x: number, z: number) => x >= 0 && z >= 0 && x < world.sizeX && z < world.sizeZ
  const wet = (x: number, z: number) => !inside(x, z) || world.getId(x, 7, z) === 'core:water'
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
  expect(cape).toBeDefined()
  entities.spawn({ transform: { x: cape!.x + 0.5, y: 8, z: cape!.z + 0.5, rotY: 0 }, blocker: { w: 3, d: 3, h: 6 } } as Entity)
  built.push({ x: cape!.x - 1, z: cape!.z - 1, w: 3, d: 3 })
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
    for (let z = 4; z < 8; z++) for (let x = 4; x < 8; x++) world.setId(x, 7, z, 'core:grass')
    expect(placement.fits(4, 4, { w: 3, d: 3 })).toBeNull()
    const at = placement.find({ x: 5, z: 5 }, { w: 3, d: 3 })
    expect(at).not.toBeNull()
    entities.spawn({ transform: { x: at!.x + 1.5, y: 8, z: at!.z + 1.5, rotY: 0 }, blocker: { w: 3, d: 3 } } as Entity)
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
