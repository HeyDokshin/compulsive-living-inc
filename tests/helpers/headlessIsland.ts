/**
 * The whole game on a real island under Node, for tests of what several plugins do together or what a save keeps:
 * every plugin and all the content, and short ways to its services, things and actions.
 */
import { vi } from 'vitest'
import type { GamePlugin } from '../../src/engine/Game'
import { headless, type HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import type { InteractionContext, InteractionDef } from '../../src/engine/interact/Interactions'
import { ISLAND_SLOT } from '../../src/engine/session/oneIsland'
import type { Entity, Services } from '../../src/sdk'

const plugins = Object.values(import.meta.glob<{ default: GamePlugin }>('../../src/plugins/*/index.{ts,tsx}', { eager: true })).map((m) => m.default)
const contentFiles = import.meta.glob<string>('../../content/**/*.json5', { eager: true, query: '?raw', import: 'default' })
const configFiles = import.meta.glob<string>('../../config/*.json5', { eager: true, query: '?raw', import: 'default' })

/** The island of a seed; `files`: content and config put over the game's own, as a mod or a changed setting would (`content/<pack>/<registry>.json5`); `without`: plugins switched off. */
export function headlessIsland(seed = 5, files: Record<string, string> = {}, without: readonly string[] = []): Promise<HeadlessGame> {
  const over = (own: Record<string, string>, dir: string) => ({
    ...own,
    ...Object.fromEntries(Object.entries(files).flatMap(([path, text]) => (path.startsWith(dir) ? [[`../../${path}`, text]] : []))),
  })
  return headless({
    plugins: plugins.filter((p) => !without.includes(p.id)),
    contentFiles: over(contentFiles, 'content/'),
    configFiles: over(configFiles, 'config/'),
    island: { seed },
  })
}

/** The date the island begins on (the tests must not depend on the day they are run); undo with `vi.useRealTimers()`. */
export function clock(year: number, month: number, day: number, hour = 12): void {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(year, month, day, hour))
}

export const service = <K extends keyof Services>(g: HeadlessGame, name: K): Services[K] => g.services.get(name)
export const playerOf = (g: HeadlessGame): Entity => g.entities.world.entities.find((e) => e.player)!
/** Everything on the island with this part. */
export const having = (g: HeadlessGame, part: string): Entity[] => g.entities.world.entities.filter((e) => part in e)
export const action = (g: HeadlessGame, id: string): InteractionDef => g.registries.get('interactions').get(id) as unknown as InteractionDef

export async function reload(g: HeadlessGame): Promise<void> {
  await g.sessions.save()
  await g.sessions.load()
}

/** What a plugin would put into the save now. */
export const savedOf = <T>(g: HeadlessGame, plugin: string): T => g.sessions.saves.snapshot()[plugin]!.data as T

/** Saved and loaded with something else in a plugin's part of the save. */
export async function reloadWith(g: HeadlessGame, plugin: string, patch: object): Promise<void> {
  await g.sessions.save()
  const save = (await g.sessions.storage.read(ISLAND_SLOT))!
  Object.assign(save.plugins[plugin]!.data as object, patch)
  await g.sessions.storage.write(save)
  await g.sessions.load()
}

/** Into a room, or back out (null): as the game does it, without the veil. */
export function goInto(g: HeadlessGame, id: string | null): void {
  const t = playerOf(g).transform!
  if (id) {
    g.interiors.enter(id, { x: t.x, y: t.y, z: t.z, rotY: 0 })
    g.transit.openSpace(id)
    const a = g.interiors.area(id)
    Object.assign(t, { x: a.x + a.w / 2, z: a.z + a.d / 2 })
  } else {
    const back = g.interiors.exit()
    g.transit.openSpace(null)
    Object.assign(t, back)
  }
  g.events.emit('interior:changed', { id })
}

/** So many of a thing in the player's hands, and nothing else in the pockets. */
export function hold(g: HeadlessGame, id: string, count = 1): void {
  const inv = playerOf(g).inventory!
  inv.slots.fill(null)
  inv.slots[0] = { id, count }
  inv.equipped = 0
}

export const carried = (g: HeadlessGame, id: string): number => playerOf(g).inventory!.slots.reduce((n, s) => n + (s?.id === id ? s.count : 0), 0)

/** The top block of a column as an action gets it, the player standing in the cell (`from`; one to the left of it). */
export function topOf(g: HeadlessGame, x: number, z: number, held: string | null = null, from: readonly [number, number] = [x - 1, z]): InteractionContext {
  const w = g.world
  const y = w.surfaceY(x, z) - 1
  const actor = playerOf(g)
  Object.assign(actor.transform!, { x: from[0] + 0.5, z: from[1] + 0.5, y: w.surfaceY(from[0], from[1]) })
  return { actor, x, y, z, block: w.getBlock(x, y, z), held, entities: [], target: undefined } as unknown as InteractionContext
}

/** The corner of an open lawn, `n` cells across: on the ground level, with nothing on it. */
export function lawnOf(g: HeadlessGame, n = 5): { x: number; z: number; y: number } {
  const w = g.world
  const busy = new Set(having(g, 'transform').map((e) => `${Math.floor(e.transform!.x)},${Math.floor(e.transform!.z)}`))
  for (let x = 12; x < w.island.sizeX - 12; x++)
    for (let z = 12; z < w.island.sizeZ - 12; z++) {
      const y = w.ground
      const open = (cx: number, cz: number) =>
        w.surfaceY(cx, cz) === y && w.getBlock(cx, y - 1, cz) === 'core:grass' && !busy.has(`${cx},${cz}`) && !g.blockers.at(cx, cz)
      let ok = true
      for (let i = 0; i < n && ok; i++) for (let j = 0; j < n && ok; j++) ok = open(x + i, z + j)
      if (ok) return { x, z, y }
    }
  throw new Error('no lawn on this island')
}
