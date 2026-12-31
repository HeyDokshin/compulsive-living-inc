/** The island's projects on ground of another kind: what counts is what the ground is (its tags), not which block it is. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { ProjectState } from '../../../src/plugins/projects/logic'
import { clock, headlessIsland, reloadWith, savedOf } from '../../helpers/headlessIsland'

beforeEach(() => clock(2026, 5, 1))
afterEach(() => void vi.useRealTimers())

const PINK = `{ entries: [
  { id: 'pink:sand', name: 'Розовый песок', color: '#f3c6c4', textures: { all: 'core:sand' }, tags: ['core:ground', 'core:diggable', 'core:beach'] },
  { id: 'pink:grass', name: 'Розовая трава', color: '#f3a6c4', textures: { all: 'core:grass' }, tags: ['core:ground', 'core:diggable', 'core:flora_soil', 'core:grassland'] },
] }`
const PINK_LAND = {
  'content/pink/blocks.json5': PINK,
  'config/terrain.json5': `{ blocks: { sand: 'pink:sand', grass: 'pink:grass' } }`,
}

it.each([
  ['the island as it is', {}, 'core:sand', 'core:grass'],
  ['an island of pink sand and grass', PINK_LAND, 'pink:sand', 'pink:grass'],
])(
  '%s has room for every project, trails and buildings',
  async (_name, files, beach, lawn) => {
    // (without the map of the island: it is painted anew for each one made, a fifth of the time all this takes)
    const g = await headlessIsland(7, files, ['minimap'])
    const state = () => savedOf<{ projects: Record<string, ProjectState> }>(g, 'projects').projects
    const ground = (id: string) => new Set(state()[id]!.route.map(({ x, z }) => g.world.getBlock(x, g.world.surfaceY(x, z) - 1, z)))
    expect(ground('projects:shore_trail')).toEqual(new Set([beach]))
    expect(ground('projects:pier')).toEqual(new Set([beach]))
    expect(ground('projects:greenhouse')).toEqual(new Set([lawn]))
    expect(ground('projects:stars')).toEqual(new Set([lawn]))
    // every stage done: the buildings stand, and what lay under them is what would be put back
    const done = Object.fromEntries(Object.entries(state()).map(([id, p]) => [id, { ...p, started: true, stage: 4, shown: 4 }]))
    await reloadWith(g, 'projects', { projects: done })
    for (const id of ['projects:greenhouse', 'projects:stars', 'projects:pier']) expect(state()[id], id).toMatchObject({ site: { built: true } })
    expect(new Set(state()['projects:greenhouse']!.site!.cells.map((c) => c.before))).toEqual(new Set([lawn]))
  },
  60_000,
)
