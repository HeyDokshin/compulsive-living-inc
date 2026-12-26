/** Where round a tree or a stone things may lie. */
import type { Entity, PluginApi } from '@sdk'

/** The cell someone stands in. */
export const feet = (e: Entity) => ({ x: Math.floor(e.transform!.x), y: e.transform!.y, z: Math.floor(e.transform!.z) })

/** Is a cell in the way of who comes up to the front of a building: so `deep` before its door, or right beside that? */
export function beforeDoors(api: PluginApi, deep: number): (x: number, z: number) => boolean {
  const kept = new Set<string>()
  for (const { blocker, transform: t } of api.entities.query('blocker', 'transform')) {
    const { w = 1, d = 1 } = blocker
    if (w < 3 || d < 3) continue
    const [x, z] = [Math.floor(t.x), Math.floor(t.z + d / 2 + 0.01)]
    for (let n = 0; n < deep; n++) for (let o = -1; o <= 1; o++) kept.add(`${x + o},${z + n}`)
  }
  return (x, z) => kept.has(`${x},${z}`)
}

function entitiesAt(api: PluginApi, x: number, z: number): Entity[] {
  const out: Entity[] = []
  for (const e of api.entities.query('transform')) if (Math.floor(e.transform.x) === x && Math.floor(e.transform.z) === z) out.push(e)
  return out
}

/** Free neighbour cells of an entity (prefer the side facing `towards`) for dropping things; those with flowers or someone in them last. */
export function freeCellsAround(
  api: PluginApi,
  e: Entity,
  blocked: { has(k: string): boolean },
  n: number,
  towards?: Entity,
  rand: () => number = api.random,
): Array<{ x: number; y: number; z: number }> {
  const t = e.transform!
  const cx = Math.floor(t.x)
  const cz = Math.floor(t.z)
  let dirs: Array<[number, number]> = [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ]
  if (towards?.transform) {
    const ax = towards.transform.x - t.x
    const az = towards.transform.z - t.z
    dirs = dirs.sort((a, b) => b[0] * ax + b[1] * az - (a[0] * ax + a[1] * az))
  } else
    for (let i = dirs.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      const d = dirs[i]!
      dirs[i] = dirs[j]!
      dirs[j] = d
    }
  const blocks = api.registry('blocks')
  const out: Array<{ x: number; y: number; z: number }> = []
  const busy: typeof out = []
  for (const [dx, dz] of dirs) {
    if (out.length >= n) break
    const x = cx + dx
    const z = cz + dz
    const y = api.world.surfaceY(x, z)
    if (y <= 0 || blocked.has(`${x},${z}`) || Math.abs(y - t.y) > 1) continue
    if (blocks.isTagged(api.world.getBlock(x, y, z), '#core:liquid') || blocks.isTagged(api.world.getBlock(x, y - 1, z), '#core:liquid')) continue
    const there = entitiesAt(api, x, z)
    if (there.some((o) => o.item || o.tree || o.rock)) continue
    // furniture, walls, weeds, an islet's own things
    const cell = { x, y, z }
    if (api.hooks.run('movement:blocked', false, cell) || api.hooks.run('place:blocked', false, cell)) continue
    ;(there.length ? busy : out).push(cell)
  }
  return out.concat(busy).slice(0, n)
}
