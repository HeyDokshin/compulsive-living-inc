/**
 * What the island has made ready at the lighthouse: shells along both edges of the way to its door, once they are gathered
 * (`f2_path`), and the shared table near it, once there is something to put on it (`f2_table`). None of it is kept as
 * such: it follows from the quests done, is laid anew as the island opens, and keeps off what the player has put there.
 */
import { jitter, ringSearch, z, type Entity, type PluginApi } from '@sdk'
import type { setupEfim } from './efim'
import { around, type Spot } from './nightPlaces'

declare module '@sdk' {
  interface Components {
    /** A thing laid out at the lighthouse. */
    capeThing?: { kind: 'shell' | 'table' }
  }
}

export const Cape = z
  .object({
    /** The shells: how far along the way they go (cells), how far from its middle they lie (blocks), how large they are (blocks a voxel of theirs), what they are. */
    cells: z.number().int().min(0).max(60).default(14),
    edge: z.number().min(0.1).max(0.5).default(0.43).meta({ step: 0.01 }),
    scale: z.number().min(0.002).max(0.1).default(0.0085).meta({ step: 0.001 }),
    shell: z.string().default('core:shell'),
    /** The table: no further from the door than this (cells), and only where so many cells are left before it for people. */
    near: z.number().int().min(1).max(12).default(5),
    room: z.number().int().min(1).max(80).default(18),
    table: z.string().default('lighthouse:shared_table'),
  })
  .prefault({})

interface Deps {
  cfg: z.infer<typeof Cape>
  /** How far from the door people gather (cells). */
  reach(): number
  tower(): Entity | undefined
  post: ReturnType<typeof setupEfim>['post']
  path(): boolean
  table(): boolean
}

/** Where the shells of a way lie: a pair for each cell, at its sides, none in the middle of another cell of the way (pure). */
export function edges(way: Spot[], cells: number, edge: number): Array<{ x: number; z: number }> {
  const out: Array<{ x: number; z: number }> = []
  for (let i = 0; i < Math.min(cells, way.length - 1); i++) {
    const [c, next] = [way[i]!, way[i + 1]!]
    const [dx, dz] = [next.x - c.x, next.z - c.z]
    // (the way goes on over a ladder, a bridge or a ferry: no edges there)
    if (Math.abs(dx) + Math.abs(dz) !== 1) break
    for (const side of [1, -1]) {
      const at = { x: c.x + 0.5 + dz * edge * side, z: c.z + 0.5 - dx * edge * side }
      const beyond = { x: Math.floor(c.x + 0.5 + dz * side), z: Math.floor(c.z + 0.5 - dx * side) }
      if (!way.some((w) => w.x === beyond.x && w.z === beyond.z)) out.push(at)
    }
  }
  return out
}

export function setupCape(api: PluginApi, d: Deps) {
  const { cfg } = d
  api.components.define('capeThing', z.object({ kind: z.enum(['shell', 'table']) }))
  const ours = api.entities.query('capeThing')
  const stand = (x: number, z: number) => api.walk.stand(x, z)

  const lay = () => {
    for (const e of [...ours]) api.entities.despawn(e)
    const tower = d.tower()
    if (!tower || !(d.path() || d.table())) return
    const { door, at: home, way } = d.post(tower)
    if (!door) return
    if (d.path())
      for (const c of edges(way, cfg.cells, cfg.edge)) {
        const y = api.walk.floorAt(c.x, c.z)
        const by = stand(Math.floor(c.x), Math.floor(c.z))
        if (by === null || Math.abs(y - by) > 0.5) continue
        const turn = jitter(Math.floor(c.x * 7), Math.floor(c.z * 7), 5)
        api.entities.spawn({
          transform: { ...c, y, rotY: turn * Math.PI * 2 },
          model: { shape: 'voxel', instanced: true, ref: cfg.shell, scale: cfg.scale * (0.85 + turn * 0.3), size: [1, 1, 1], color: '#fff', anchor: 'bottom' },
          capeThing: { kind: 'shell' },
        })
      }
    if (!d.table()) return
    const y = stand(door.x, door.z)
    const taken = (x: number, z: number) => (x === home.x && z === home.z) || way.some((c) => c.x === x && c.z === z)
    const apart = (x: number, z: number) => !taken(x, z) && !taken(x + 1, z) && !taken(x - 1, z)
    // (on a narrow cape people need every cell there is, and one table may stand in the way to many)
    const left = (x: number, z: number) => around(door, (cx, cz) => (cx === x && cz === z ? null : stand(cx, cz)), d.reach()).length
    const c = ringSearch(door.x - 2, door.z + 1, 0, cfg.near, (x, z) => stand(x, z) === y && apart(x, z) && left(x, z) >= cfg.room)
    if (!c) return
    api.entities.spawn({
      name: 'lh.cape.table',
      transform: { x: c.x + 0.5, y: y!, z: c.z + 0.5, rotY: 0 },
      model: { shape: 'voxel', ref: cfg.table, size: [1, 1, 1], color: '#fff', anchor: 'bottom' },
      blocker: { w: 1, d: 1, h: 1 },
      capeThing: { kind: 'table' },
    })
  }
  return { lay }
}
