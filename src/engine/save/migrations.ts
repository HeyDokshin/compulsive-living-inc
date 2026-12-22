import { SAVE_FORMAT, type SaveData } from './format'

/** A save with an item's id replaced everywhere in what entities and plugins keep. */
function renamed(d: SaveData, from: string, to: string): SaveData {
  const swap = (v: unknown): unknown => {
    if (v === from) return to
    if (Array.isArray(v)) return v.map(swap)
    if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype)
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k === from ? to : k, swap(x)]))
    return v
  }
  return { ...d, entities: swap(d.entities) as SaveData['entities'], plugins: swap(d.plugins) as SaveData['plugins'] }
}

/**
 * Upgrades of the save file format, keyed by the version they upgrade FROM.
 * Example when format 2 arrives:
 *   1: (d) => ({ ...d, format: 2, newField: defaultValue }),
 */
const MIGRATIONS: Record<number, (data: SaveData) => SaveData> = {
  // 0.16: world levels. Older islands stood one block above the sea (land at 9, sea at 8): keep them
  // so, or buildings and newcomers find no ground level to stand on.
  1: (d) => ({ ...d, format: 2, world: { ...d.world, config: { ground: 9, sea: 8, ...d.world.config } } }),
  // 0.50: raised land is two blocks high; islands made before keep their one. The mattock is the big shovel now.
  // 0.81: components have versions; before, every one was the first.
  3: (d) => ({ ...d, format: 4, components: {} }),
  2: (d) => ({ ...renamed(d, 'landscaping:mattock', 'landscaping:big_shovel'), format: 3, world: { ...d.world, config: { tier: 1, ...d.world.config } } }),
}

export function migrateSave(data: SaveData): SaveData {
  let d = data
  while (d.format < SAVE_FORMAT) {
    const step = MIGRATIONS[d.format]
    if (!step) throw new Error(`no migration from save format ${d.format}`)
    d = step(d)
  }
  if (d.format > SAVE_FORMAT) throw new Error(`save format ${d.format} is newer than this game (${SAVE_FORMAT})`)
  return d
}
