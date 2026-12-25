/** The whole game under Node, for what several plugins make together: every plugin on a real island, and its rooms. */
import type { GamePlugin } from '../../src/engine/Game'
import { headless, type HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import type { Entity } from '../../src/engine/types'

const plugins = Object.values(import.meta.glob<{ default: GamePlugin }>('../../src/plugins/*/index.{ts,tsx}', { eager: true })).map((m) => m.default)
const contentFiles = import.meta.glob<string>('../../content/**/*.json5', { eager: true, query: '?raw', import: 'default' })
const configFiles = import.meta.glob<string>('../../config/*.json5', { eager: true, query: '?raw', import: 'default' })

export const HOME = 'house:home'

export type Whole = HeadlessGame
export const wholeIsland = (seed: number) => headless({ plugins, contentFiles, configFiles, island: { seed } })

type Placed = Entity & { transform: NonNullable<Entity['transform']> }
/** Everything on the island and in its rooms that has this part. */
export const allWith = (g: Whole, part: string) => g.entities.world.entities.filter((e): e is Placed => part in e && !!e.transform)
export const player = (g: Whole) => allWith(g, 'player')[0]!
/** What a plugin keeps in the save, as it is now. */
export const kept = <T>(g: Whole, plugin: string) => g.sessions.saves.snapshot()[plugin]!.data as T

/** Into a room (its id) or back out (null): `RoomTransit.change` without the veil and the wait for the picture. */
export function go(g: Whole, room: string | null): void {
  const t = player(g).transform
  if (room) {
    const a = g.interiors.area(room)
    g.interiors.enter(room, { x: t.x, y: t.y, z: t.z, rotY: t.rotY })
    g.transit.openSpace(room)
    Object.assign(t, { x: a.x + a.w / 2, z: a.z + a.d / 2 })
  } else {
    const back = g.interiors.exit()!
    g.transit.openSpace(null)
    Object.assign(t, back)
  }
  g.events.emit('interior:changed', { id: room })
}

/** Save, change what was written if there is anything to change, and load it again (in the room it was saved in). */
export async function reopen(
  g: Whole,
  change?: (data: { entities: Array<{ components: object }>; plugins: Record<string, { data: unknown }> }) => void,
): Promise<void> {
  await g.sessions.save()
  if (change) {
    const data = (await g.sessions.storage.read(g.sessions.session.slot))!
    change(data as never)
    await g.sessions.storage.write(data)
  }
  await g.sessions.load()
}

/** The corner of open lawn `n` cells across: level, nothing on it, clear of buildings. */
export function lawn(g: Whole, n: number): { x: number; y: number; z: number } {
  const w = g.world
  const busy = new Set(allWith(g, 'transform').map((e) => `${Math.floor(e.transform.x)},${Math.floor(e.transform.z)}`))
  const open = (x: number, y: number, z: number) =>
    w.surfaceY(x, z) === y && w.getBlock(x, y - 1, z) === 'core:grass' && !busy.has(`${x},${z}`) && g.placement.fits(x, z) !== null
  for (let x = 12; x < w.island.sizeX - 12; x++)
    for (let z = 12; z < w.island.sizeZ - 12; z++) {
      const y = w.surfaceY(x, z)
      let ok = true
      for (let i = 0; i < n && ok; i++) for (let j = 0; j < n && ok; j++) ok = open(x + i, y, z + j)
      if (ok) return { x, y, z }
    }
  throw new Error('no lawn on this island')
}
