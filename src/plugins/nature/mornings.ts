/** What a morning brings: a few dig spots on grass and sand, sticks under the trees — the same for an island and a day. */
import type { Entity, PluginApi } from '@sdk'
import { onLand } from '@shared/onLand'
import { freeCellsAround } from './cells'
import type { Config } from './config'
import { dayRandom } from './looks'

export function setupMornings(
  api: PluginApi,
  cfg: Config,
  on: { homeTrees: () => Array<Entity & { transform: NonNullable<Entity['transform']> }>; blocked: { has(k: string): boolean } },
) {
  api.placement.mark('digSpot', 'wild')
  const spawnDigSpots = () => {
    for (const e of [...api.entities.query('digSpot')]) api.entities.despawn(e)
    const w = api.world
    const rand = dayRandom(w.seed, api.time.dayIndex)
    const zones = api.services.find('terrain:zones')
    let left = onLand(api.placement.land, cfg.digSpotsPer1000)
    for (let tries = 0; tries < 3000 && left > 0; tries++) {
      const x = 3 + Math.floor(rand() * (w.sizeX - 6))
      const z = 3 + Math.floor(rand() * (w.sizeZ - 6))
      const y = api.placement.fits(x, z, { ground: ['#core:grassland', '#core:beach'] })
      if (y === null) continue
      const zone = zones?.zoneAt(x, z)
      if (zone && rand() >= (cfg.digZones[zone] ?? 1)) continue
      api.entities.spawn('nature:dig_spot', { transform: { x: x + 0.5, y: y + 0.01, z: z + 0.5, rotY: 0 } })
      left--
    }
  }

  const sticksLying = () => {
    let n = 0
    for (const e of api.entities.query('item')) if (e.item.id === cfg.sticks.item) n++
    return n
  }
  const stickLook = (e: Entity, r: number) => {
    const { models } = cfg.sticks
    if (e.model && models.length) e.model.ref = models[Math.floor(r * models.length)]!
  }
  const dropSticks = () => {
    const c = cfg.sticks
    const rand = dayRandom(api.world.seed ^ 0x571c, api.time.dayIndex)
    // (nobody comes to a tree out on a rock in the sea)
    const zones = api.services.find('terrain:zones')
    const known = !!zones?.landmarks().length
    const reached = on.homeTrees().filter((e) => !known || zones!.zoneAt(e.transform.x, e.transform.z))
    const under = reached.sort((a, b) => a.transform.x - b.transform.x || a.transform.z - b.transform.z)
    for (let n = Math.min(onLand(api.placement.land, c.perDayPer1000), onLand(api.placement.land, c.maxPer1000) - sticksLying()); n > 0 && under.length; n--) {
      const tree = under.splice(Math.floor(rand() * under.length), 1)[0]!
      const at = freeCellsAround(api, tree, on.blocked, 1, undefined, rand)[0]
      if (at) stickLook(api.services.get('items:inventory').spawnDrop(c.item, 1, at.x + 0.5, at.y, at.z + 0.5), rand())
    }
  }
  return {
    spawnDigSpots,
    dropSticks,
    stickLook,
    /** As many sticks lie about as there may be. */
    littered: () => sticksLying() >= onLand(api.placement.land, cfg.sticks.maxPer1000),
  }
}
