/**
 * Is there room on the island of a seed for all that comes to stand there? The buildings, homes, project plots and the
 * landing are put down one after another as the plugins do it, by the same rules, but without the game: quick enough for hundreds of seeds.
 */
import { Entities } from '../../src/engine/ecs/Entities'
import { EventBus } from '../../src/engine/events/EventBus'
import { Hooks } from '../../src/engine/events/Hooks'
import { Registry } from '../../src/engine/registry/Registry'
import type { BlockDef, Entity, GameEvents, GameHooks, PrefabDef } from '../../src/engine/types'
import { Placement, type SiteSpec } from '../../src/engine/world/Placement'
import { islandMap, PLACE_KINDS, PlaceFinder } from '../../src/engine/world/places'
import type { VoxelWorld } from '../../src/engine/world/VoxelWorld'
import { type TerrainData, waterKindAt } from '../../src/plugins/terrain/gen'
import { planRoute } from '../../src/plugins/projects/route'
import { findLanding } from '../../src/shared/landing'
import { faultsOf } from '../plugins/terrain/islandRules'
import { GROUND, island, SIZE } from '../plugins/terrain/terrainIsland'

const GRASS = { ground: ['core:grass'] }
const GROUNDS = ['core:grass', 'core:sand', 'core:dirt', 'core:stone', 'core:cliff']

function placementOn(world: VoxelWorld) {
  const blocks = new Registry<BlockDef>('blocks')
  for (const id of ['grass', 'sand', 'dirt', 'cliff', 'stone', 'planks', 'water'])
    blocks.register({ id: `core:${id}`, solid: id !== 'water', tags: id === 'water' ? ['core:liquid'] : ['core:ground'] } as BlockDef, 'core')
  const hooks = new Hooks<GameHooks>()
  const entities = new Entities(new Registry<PrefabDef>('prefabs'), new EventBus<GameEvents>(), hooks)
  const rules = { clearance: 1, edge: 1, step: 1, relax: ['edge', 'clearance'] as const }
  return {
    entities,
    placement: new Placement(
      world,
      blocks,
      entities,
      hooks,
      () => ({ ...rules, relax: [...rules.relax] }),
      () => null,
    ),
  }
}

/** The map stories look for their places on (without what grows), and who finds them. */
function placesOf(world: VoxelWorld, data: TerrainData, seed: number) {
  const kindAt = (x: number, z: number) => {
    const i = x + z * SIZE
    return data.bridge![i] || (data.land[i] && !data.river[i]) ? null : waterKindAt(data, i)
  }
  const map = islandMap(
    {
      sizeX: SIZE,
      sizeZ: SIZE,
      getBlock: (x, y, z) => world.getId(x, y, z),
      surfaceY: (x, z) => {
        let y = world.height
        while (y > 0 && ['air', 'core:water'].includes(world.getId(x, y - 1, z))) y--
        return y
      },
    },
    kindAt,
    { trees: [], flowers: [] },
    (block) => block === 'core:sand',
  )
  return { map, finder: new PlaceFinder(map, seed, 2) }
}

/** Kinds of places the island of a seed has none of (groves and meadows, which grow later, not asked). */
export async function placesLacking(seed: number): Promise<string[]> {
  const { world, data } = await island(seed)
  const { finder } = placesOf(world, data, seed)
  return PLACE_KINDS.filter((kind) => kind !== 'grove' && kind !== 'meadow' && !finder.rank(kind).length)
}

/** What found no room (nothing: all of it did). */
async function lacking(seed: number): Promise<string[]> {
  const { world, data } = await island(seed)
  const { entities, placement } = placementOn(world)
  const out: string[] = []
  const mid = SIZE / 2
  const build = (name: string, w: number, d: number, near: { x: number; z: number }, spec: SiteSpec, from = 0, to = 60) => {
    const at = placement.find(near, { w, d, front: 1, ...spec }, from, to)
    if (!at || at.y !== GROUND) return void out.push(name)
    entities.spawn({ transform: { x: at.x + w / 2, y: at.y, z: at.z + d / 2, rotY: 0 }, blocker: { w, d, h: 4 } } as Entity)
  }
  // the village: near the middle, as the plugins put it
  build('house', 7, 5, { x: mid - 3, z: mid - 3 }, { ...GRASS, apart: 2 }, 4, 20)
  build('shop', 7, 5, { x: mid - 3, z: mid - 2 }, { ...GRASS, apart: 3 }, 2, 24)
  build('museum', 5, 5, { x: mid - 2, z: mid - 2 }, { ...GRASS, apart: 3 }, 0, 28)
  build('administration', 7, 6, { x: mid - 3, z: mid - 15 }, { ...GRASS, apart: 3 }, 0, 32)
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + seed
    build(`home ${i}`, 4, 4, { x: Math.round(mid + Math.cos(a) * 26), z: Math.round(mid + Math.sin(a) * 26) }, { ...GRASS, apart: 3 })
  }
  build('greenhouse', 7, 5, { x: mid + 24, z: mid }, GRASS, 0, 70)
  build('stars', 5, 3, { x: mid, z: mid - 24 }, GRASS, 0, 70)
  // the lighthouse on a cape
  const { map, finder } = placesOf(world, data, seed)
  const capes = finder.rank('cape')
  if (!placement.relax((fits) => capes.find((p) => fits(p.x - 2, p.z - 2, { w: 5, d: 5, front: 1, ground: GROUNDS }) !== null) ?? null)) out.push('lighthouse')
  // the shore: a trail, the boat's landing with nothing but sea on its way, a second pier off it
  const sand = (x: number, z: number) => map.sand(x, z) && map.land(x, z) === GROUND
  const shore = { land: (x: number, z: number) => map.land(x, z), suitable: sand, free: () => true }
  if (planRoute(shore, finder.rank('shore'), 24).length < 24) out.push('shore trail')
  const cell = (x: number, z: number) => (map.water(x, z) === 'sea' ? 'sea' : sand(x, z) ? 'sand' : 'other')
  const query = { sizeX: SIZE, sizeZ: SIZE, cell }
  const landing = findLanding(query, {
    length: 5,
    clear: 28,
    near: { x: mid, z: mid },
    accept: (l) =>
      placement.fits(l.x, l.z, { anywhere: true, ground: ['core:sand'] }) !== null || placement.fits(l.x - l.dx, l.z - l.dz, { anywhere: true }) !== null,
  })
  if (!landing) return [...out, 'landing']
  if (Math.hypot(landing.x - mid, landing.z - mid) > 48) out.push(`landing ${landing.x},${landing.z} is far off`)
  const taken = (x: number, z: number) => Math.hypot(x - landing.x, z - landing.z) < 10
  if (!findLanding({ ...query, cell: (x, z) => (taken(x, z) ? 'other' : cell(x, z)) }, { length: 5, clear: 2, near: landing })) out.push('second pier')
  return out
}

/** What is wrong with the islands of these seeds: the rules of an island broken, things that find no room. */
export async function wrongWith(from: number, to: number): Promise<string[]> {
  const out: string[] = []
  for (let seed = from; seed <= to; seed++) {
    const wrong = [...faultsOf(await island(seed)), ...(await lacking(seed)).map((what) => `no room: ${what}`)]
    if (wrong.length) out.push(`seed ${seed}: ${wrong.join(', ')}`)
  }
  return out
}
