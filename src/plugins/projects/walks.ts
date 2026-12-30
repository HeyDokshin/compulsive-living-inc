/** Neighbours who come for a walk on a finished trail in the evening. */
import { pickDaily, type PluginApi } from '@sdk'
import type { ProjectDef } from './defs'
import { GREENHOUSE } from './greenhouse'
import type { Cell } from './logic'

export interface Strolls {
  strollers: number
  strollFrom: number
  strollTo: number
  strollCells: number
  strollMinutes: number
}

interface Deps {
  /** The projects done, and the cells each is laid along. */
  open(): ProjectDef[]
  routeOf(p: ProjectDef): readonly Cell[]
  greenhouse(): { x: number; z: number } | null | undefined
}

/** Returned: who comes today is picked anew. */
export function setupWalks(api: PluginApi, cfg: Strolls, { open, routeOf, greenhouse }: Deps): () => void {
  /** Who comes today: their turn (apart from each other along the trail) and which trail. */
  const strollers = new Map<string, { turn: number; project: ProjectDef }>()
  /** Those we sent: a neighbour with a place of their own (`stories`) is not ours to place. */
  const sent = new Set<string>()
  const invite = () => {
    strollers.clear()
    const trails = open().filter((p) => routeOf(p).length)
    const bond = api.services.find('villagers:bond')
    if (!trails.length || !bond) return
    pickDaily(bond.ids(), cfg.strollers, api.world.seed | 0, api.time.dayIndex, 'projects:stroll').forEach((id, turn) =>
      strollers.set(id, { turn, project: trails[((api.time.dayIndex % trails.length) + trails.length + turn) % trails.length]! }),
    )
  }
  api.events.on('time:day', invite)
  // (after all who have a place of their own for a neighbour: whom they send isn't free, whom we send goes to the trail)
  const LAST = { priority: 10 }
  api.hooks.tap(
    'villagers:activity',
    (what, { id, hour }) => {
      // in at home but awake: they come out, unless the player may be in there with them
      const free = what !== 'sleep' && what !== 'own' && (what !== 'home' || sent.has(id) || api.interiors.current === null)
      const go = free && strollers.has(id) && hour >= cfg.strollFrom && hour < cfg.strollTo
      if (!go) {
        sent.delete(id)
        return what
      }
      sent.add(id)
      return 'own'
    },
    LAST,
  )
  api.hooks.tap(
    'villagers:spot',
    (spot, { id }) => {
      const who = sent.has(id) ? strollers.get(id) : undefined
      if (!who) return spot
      const route = routeOf(who.project)
      const leg = Math.floor((api.time.hour * 60) / cfg.strollMinutes)
      const house = who.project.id === GREENHOUSE && greenhouse()
      if (house && (leg + who.turn) % 2 === 0 && !api.world.blockerAt(Math.floor(house.x), Math.floor(house.z) + 2))
        return { x: house.x, z: house.z + 2, face: { x: house.x + 1, z: house.z + 2 } }
      const from = leg * cfg.strollCells + who.turn * Math.floor(route.length / Math.max(1, strollers.size))
      for (let i = 0; i < route.length; i++) {
        const c = route[(from + i) % route.length]!
        if (api.world.blockerAt(c.x, c.z)) continue
        const next = route[(from + i + 1) % route.length]!
        return { x: c.x + 0.5, z: c.z + 0.5, face: { x: next.x + 0.5, z: next.z + 0.5 } }
      }
      return spot
    },
    LAST,
  )
  return invite
}
