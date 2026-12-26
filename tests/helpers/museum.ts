/** The museum's halls as the content lays them out. */
import { LayoutSchema } from '../../src/plugins/museum/hallLook'
import { parseHall, type HallPlan, type SlotKind } from '../../src/plugins/museum/layout'
import { StandSchema, type StandDef } from '../../src/plugins/museum/stands'
import { repoJson5 } from './content'

const entries = (file: string) => repoJson5<{ entries: Array<{ id: string }> }>(`content/museum/${file}.json5`).entries

export const LAYOUTS = entries('museum.layouts').map((e) => LayoutSchema.parse(e))
export const STANDS = new Map<string, StandDef>(entries('museum.stands').map((e) => [e.id, StandSchema.parse(e)]))
export const hallPlan = (id: string): HallPlan => {
  const l = LAYOUTS.find((e) => e.id === id)
  if (!l) throw new Error(`no hall ${id}`)
  return parseHall(l.rows, l)
}

/** How many cells there are for a kind, over all the halls. */
export const cellsFor = (kind: SlotKind | 'artifact'): number =>
  LAYOUTS.map((l) => hallPlan(l.id)).reduce(
    (n, p) => n + Object.entries(p.cases).reduce((m, [c, def]) => m + (def.holds === kind ? p.slots[c]!.length : 0), 0),
    0,
  )

/** Cells that can be walked to from where one comes in. */
export function reach(p: HallPlan): Set<string> {
  const from = [Math.floor(p.spawn.x), Math.floor(p.spawn.z)] as const
  const seen = new Set([from.join()])
  const open = [from]
  while (open.length) {
    const [x, z] = open.pop()!
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const [nx, nz] = [x + dx, z + dz]
      const k = `${nx},${nz}`
      if (seen.has(k) || nx < 0 || nz < 0 || nx >= p.width || nz >= p.depth || p.blocked.has(k)) continue
      seen.add(k)
      open.push([nx, nz])
    }
  }
  return seen
}
