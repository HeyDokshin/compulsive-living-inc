import { ringSearch, z, type PluginApi } from '@sdk'
import { findLanding, pierCells } from '@shared/landing'
import type { ProjectDef } from './defs'
import type { Cell, ProjectState } from './logic'

const coord = z.number().int().nonnegative()
const cell = z.object({ x: coord, z: coord, y: coord })
export const Change = cell.extend({ before: z.string(), after: z.enum(['projects:boardwalk', 'projects:bed']) })
/** A cell of a trail's planks; `lifted`: someone took them up, and they are not laid there again. */
export const Laid = Change.extend({ lifted: z.boolean() })
export type Laid = z.infer<typeof Laid>
export const Site = z.object({
  entrance: cell,
  cells: z.array(Change).min(1).max(128),
  built: z.boolean(),
})
export type Site = z.infer<typeof Site>
/** The block of planks: a trail's deck, a building's floor. */
export const DECK = 'projects:boardwalk' as const
/** The ground a project is on where its entry names none (a `#tag`, or a block's id): a trail and a dock, and a building. */
export const BEACH = '#core:beach'
const LAWN = '#core:grassland'
const bed = 'projects:bed'

type LandSpec = Exclude<NonNullable<ProjectDef['site']>, { kind: 'dock' }>
/** The same floor plan reconstructs ownership for older saves with an anchor. `before`: the block that lies (or lay) in a cell. */
export function landSite(spec: LandSpec, x: number, y: number, z: number, before: (x: number, y: number, z: number) => string): Site {
  const { w, d } = spec
  const mid = Math.floor(w / 2)
  return {
    built: false,
    entrance: { x: x + mid, z: z + d, y },
    cells: Array.from({ length: w * d }, (_, i) => {
      const u = i % w,
        v = Math.floor(i / w)
      const soil = spec.kind === 'house' && u > 0 && u < w - 1 && u !== mid && v > 0 && v < d - 1
      const at = { x: x + u, y: y - 1, z: z + v }
      return { ...at, before: before(at.x, at.y, at.z), after: soil ? bed : DECK }
    }),
  }
}

export function planSite(api: PluginApi, p: ProjectDef, near: Cell, from: Cell, reserved: Set<string>): Site | null {
  const spec = p.site
  if (!spec) return null
  const { world } = api
  const blocks = api.registry('blocks')
  const reaches = (to: Cell, avoid?: (x: number, z: number) => boolean) => api.walk.path(from, { to, avoid, links: true }) !== null
  const plankAt = (x: number, y: number, z: number) => ({ x, y, z, before: world.getBlock(x, y, z), after: DECK })
  const taken = (x: number, z: number) => reserved.has(x + ',' + z) || !!world.blockerAt(x, z)
  if (spec.kind === 'dock') {
    const wet = (x: number, z: number) => blocks.isTagged(world.getBlock(x, world.surfaceY(x, z), z), '#core:liquid')
    const l = findLanding(
      {
        sizeX: world.sizeX,
        sizeZ: world.sizeZ,
        cell: (x, z) => {
          if (taken(x, z)) return 'other'
          if (wet(x, z)) return 'sea'
          const id = world.getBlock(x, world.surfaceY(x, z) - 1, z)
          return id === DECK || blocks.matches(id, p.ground ?? BEACH) ? 'sand' : 'other'
        },
      },
      {
        near,
        length: spec.length,
        clear: 2,
        accept: (l) => {
          const y = world.surfaceY(l.x, l.z)
          return (
            pierCells(l).every(
              ({ x, z }) => x >= 0 && z >= 0 && x < world.sizeX && z < world.sizeZ && world.surfaceY(x, z) < y && world.getBlock(x, y, z) === 'air',
            ) && reaches({ x: l.x, z: l.z })
          )
        },
      },
    )
    if (!l) return null
    const y = world.surfaceY(l.x, l.z)
    return { entrance: { x: l.x, z: l.z, y }, cells: pierCells(l).map((c) => plankAt(c.x, y - 1, c.z)), built: false }
  }
  const { w, d } = spec
  const ground = p.ground ?? LAWN
  const plot = { w, d, front: 1, ground: [ground] }
  const mid = Math.floor(w / 2)
  return api.placement.relax((fits) => {
    let found: Site | null = null
    ringSearch(Math.floor(near.x) - mid, Math.floor(near.z) - d, 0, Math.max(world.sizeX, world.sizeZ), (x, z) => {
      if (x < 0 || z < 0 || x + w > world.sizeX || z + d >= world.sizeZ) return false
      const y = fits(x, z, plot)
      if (y === null) return false
      const { cells, entrance } = landSite(spec, x, y, z, world.getBlock)
      if (cells.some((c) => taken(c.x, c.z) || !blocks.matches(c.before, ground)) || taken(entrance.x, entrance.z)) return false
      if (!reaches(entrance, (a, b) => a >= x && a < x + w && b >= z && b < z + d)) return false
      found = { cells, entrance, built: false }
      return true
    })
    return found
  })
}

/** Can what was planned still be built just there: the ground as it was, nothing standing on it, its entrance reached? */
export function stillFree(api: PluginApi, site: Site, from: Cell, reserved: ReadonlySet<string>): boolean {
  const { world } = api
  const open = ({ x, z }: Cell) => !reserved.has(x + ',' + z) && !world.blockerAt(x, z)
  if (!open(site.entrance) || !site.cells.every((c) => open(c) && world.getBlock(c.x, c.y, c.z) === c.before)) return false
  return api.walk.path(from, { to: site.entrance, links: true }) !== null
}

/** Only commit the ownership record after all edits survive world hooks. */
export function construct(api: PluginApi, site: Site): boolean {
  const { world } = api
  const edits: Site['cells'] = []
  for (const c of site.cells) {
    const { x, y, z, before, after } = c
    const block = world.getBlock(x, y, z)
    if (block === after && site.built) continue
    const wrote = block === before && !world.blockerAt(x, z) && world.setBlock(x, y, z, after)
    if (wrote) edits.push(c)
    if (!wrote || world.getBlock(x, y, z) !== after) {
      for (const e of edits.reverse()) world.setBlock(e.x, e.y, e.z, e.before)
      return false
    }
  }
  for (const c of edits) api.placement.clear(c, {})
  site.built = true
  return true
}

export function restore(api: PluginApi, s: ProjectState) {
  for (const { x, y, z, before, after } of [...(s.deck ?? []), ...(s.site?.built ? s.site.cells : [])])
    if (api.world.getBlock(x, y, z) === after) api.world.setBlock(x, y, z, before)
}
