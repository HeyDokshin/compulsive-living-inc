/** Places on the island a story sends one to. They are read from `api.world`: look only while the player is on the island. */
import { islandMap, type PLACE_KINDS, PlaceFinder, type PluginApi } from '@sdk'
import type { Saved } from './defs'

export type PlaceKind = (typeof PLACE_KINDS)[number]
export const GROUND = ['#core:ground']

/** `cfg.near`: how close one comes for a visit to count. */
export function setupPlaces(api: PluginApi, cfg: { near: number }) {
  // the island changes under our hands: looked at anew for each search
  const look = () => {
    const water = api.services.find('terrain:water') ?? null
    const spots = (c: 'tree' | 'flower') => [...api.entities.query(c, 'transform')].map((e) => e.transform)
    const blocks = api.registry('blocks')
    const map = islandMap(api.world, water && ((x, z) => water.kindAt(x, z)), { trees: spots('tree'), flowers: spots('flower') }, (b) =>
      blocks.isTagged(b, '#core:beach'),
    )
    return new PlaceFinder(map, api.world.seed | 0, 1 + api.engineConfig.placement.edge)
  }
  // A missing landmark must not grant a finale. Keep its substitute outside the
  // other marker's trigger radius, even on an island without trees or water.
  const goalAt = (map: PlaceFinder, kind: PlaceKind, goals: Saved['goals'][string]) => {
    const spec = { ground: GROUND, anywhere: true }
    const taken = Object.values(goals)
    const find = (target: PlaceKind) => {
      const all = map.rank(target)
      return api.placement.relax((fits) => {
        const p = all.find((c) => taken.every((g) => Math.hypot(g.x - c.x, g.z - c.z) > 2 * cfg.near) && fits(c.x, c.z, spec) !== null)
        return p ? { x: p.x, z: p.z } : null
      })
    }
    const exact = find(kind)
    if (exact) return exact
    const other = kind !== 'far' && find('far')
    return other ? { ...other, fallback: true } : null
  }
  return { look, goalAt }
}
