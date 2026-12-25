/**
 * What the island office may ask of the neighbours (`villagers:office`): to move away — they go the
 * next morning, and until then may be told to stay — and to have a home moved to another plot.
 * The friendship of one who left is kept, as with anyone who moves out.
 */
import type { Entity, PluginApi } from '@sdk'
import type { VillagersConfig } from './config'
import type { Resident } from './types'

export interface Office {
  /** As many may live on the island. */
  limit(): number
  /** Ask them to move away: they leave the next morning (false: they don't live here, or are leaving already). */
  askToLeave(id: string): boolean
  /** They stay after all (false: they weren't leaving). */
  keep(id: string): boolean
  /** The day they leave (-1: they aren't leaving). */
  leaving(id: string): number
  /** Would their home stand with this cell as its plot's corner? (Its own plot now is no hindrance.) */
  fits(id: string, x: number, z: number): boolean
  /** Move their home there, and them to its door; false, and nothing moved, when it doesn't fit. */
  moveHome(id: string, x: number, z: number): boolean
  /** Do they live in a tent still? */
  inTent(id: string): boolean
  /** A house in place of their tent, on the same plot; false when there is no tent to build over. */
  build(id: string): boolean
}

declare module '@sdk' {
  interface Services {
    'villagers:office': Office
  }
  interface GameEvents {
    'villagers:homeMoved': { id: string }
    'villagers:homeBuilt': { id: string }
  }
}

interface Deps {
  /** Their furniture is taken away: the next visit finds the room furnished as it is by then. */
  emptied(id: string): void
  cfg: VillagersConfig
  resident: (id: string) => Resident | undefined
  touch: () => void
  homes: Iterable<Entity & { transform: NonNullable<Entity['transform']> }>
  homeOf: (id: string) => Entity | undefined
  npcOf: (id: string) => Entity | undefined
  door: (home: Entity) => { x: number; z: number }
  /** Their home with this building (the one it has, by default), as big as its plot lets it. */
  drawHome: (home: Entity, ref?: string) => void
  /** What a home's plot needs. */
  site: () => NonNullable<Parameters<PluginApi['placement']['find']>[1]>
  /** The house (a model id) that is theirs to have built. */
  houseFor: (id: string) => string
  /** They are out of doors again, with nowhere they were going. */
  outside: (npc: Entity) => void
}

/** Kept with the island's claims: leaving on that day is what the office asked of them, not their own idea. */
export const askedToLeave = (id: string, day: number) => `villagers:asked:${id}:${day}`

export function setupOffice(api: PluginApi, { emptied, cfg, resident, touch, homes, homeOf, npcOf, door, drawHome, site, houseFor, outside }: Deps) {
  const fits = (id: string, x: number, z: number) => {
    const home = homeOf(id)
    const blocker = home?.blocker
    if (!home || !blocker) return false
    const n = cfg.homeSize
    for (const h of homes) if (h !== home && Math.hypot(h.transform.x - (x + n / 2), h.transform.z - (z + n / 2)) < cfg.homeSpacing) return false
    // (the home itself stands in the way of a plot that overlaps its own)
    api.entities.unset(home, 'blocker')
    // (with the rules eased one by one, as for a home that is new: the player chose the place)
    const spec = site()
    const level = api.placement.relax((ok) => ok(x, z, spec))
    api.entities.set(home, 'blocker', blocker)
    return level !== null
  }

  api.services.provide('villagers:office', {
    limit: () => cfg.maxResidents,
    askToLeave: (id) => {
      const r = resident(id)
      if (!r || r.leaving >= 0) return false
      r.leaving = api.time.dayIndex + 1
      api.time.claim(askedToLeave(id, r.leaving))
      touch()
      return true
    },
    keep: (id) => {
      const r = resident(id)
      if (!r || r.leaving < 0) return false
      r.leaving = -1
      touch()
      return true
    },
    leaving: (id) => resident(id)?.leaving ?? -1,
    fits,
    moveHome: (id, x, z) => {
      const home = homeOf(id)
      if (!home?.transform || !home.blocker || !fits(id, x, z)) return false
      const n = cfg.homeSize
      // (one that found no room to grow on an older island is as big as the others on its new plot)
      const blocker = { ...home.blocker, w: n, d: n }
      api.placement.clear({ x, z }, { w: n, d: n, front: 1 })
      api.entities.unset(home, 'blocker')
      Object.assign(home.transform, { x: x + n / 2, z: z + n / 2 })
      api.entities.set(home, 'blocker', blocker)
      drawHome(home)
      const npc = npcOf(id)
      if (npc?.transform) {
        const step = door(home)
        const at = api.placement.find(step, { anywhere: true }) ?? { ...step, y: api.world.surfaceY(step.x, step.z) }
        Object.assign(npc.transform, { x: at.x + 0.5, y: at.y, z: at.z + 0.5 })
        outside(npc)
      }
      api.events.emit('villagers:homeMoved', { id })
      return true
    },
    inTent: (id) => !!resident(id)?.tent,
    build: (id) => {
      const r = resident(id)
      const home = homeOf(id)
      if (!r?.tent || !home?.model) return false
      r.tent = false
      // (a new home, furnished anew on the first visit)
      emptied(id)
      drawHome(home, houseFor(id))
      touch()
      api.events.emit('villagers:homeBuilt', { id })
      return true
    },
  })
}
