/** The landing: a pier on a beach close to the shop, the way from it to the stall, the sea's level by it. */
import type { Entity, PluginApi } from '@sdk'
import type { OnboardingConfig } from './config'
import { findLanding, pierCells, pierPoint, type Cell, type Landing } from './landing'

export function setupPier(api: PluginApi, cfg: OnboardingConfig) {
  const blocks = api.registry('blocks')
  const liquid = (x: number, y: number, z: number) => blocks.isTagged(api.world.getBlock(x, y, z), '#core:liquid')
  const cellOf = (x: number, z: number): Cell => {
    const y = api.world.surfaceY(x, z)
    if (y <= 0) return 'other'
    if (liquid(x, y, z)) return 'sea'
    return blocks.isTagged(api.world.getBlock(x, y - 1, z), '#core:beach') && !api.world.blockerAt(x, z) ? 'sand' : 'other'
  }
  let stallE: Entity | undefined
  const stall = (): Entity | undefined => {
    if (stallE && api.entities.world.has(stallE)) return stallE
    stallE = undefined
    for (const e of api.entities.world.with('shopStall', 'transform')) return (stallE = e)
    return undefined
  }
  const routeToShop = (from: { x: number; z: number }) => {
    const shop = stall()
    if (!shop?.transform) return null
    const to = { x: Math.floor(shop.transform.x), z: Math.floor(shop.transform.z) }
    const x0 = Math.floor(shop.transform.x - (shop.blocker?.w ?? 1) / 2 + 0.001)
    const z0 = Math.floor(shop.transform.z - (shop.blocker?.d ?? 1) / 2 + 0.001)
    const x1 = x0 + (shop.blocker?.w ?? 1) - 1
    const z1 = z0 + (shop.blocker?.d ?? 1) - 1
    const goal = (x: number, z: number) => Math.max(x0 - x, x - x1, 0) + Math.max(z0 - z, z - z1, 0) === 1
    return api.walk.path(from, { to, goal, links: true })
  }

  const buildLanding = (): Landing | null => {
    const s = stall()?.transform
    const near = s ? { x: s.x, z: s.z } : { x: api.world.sizeX / 2, z: api.world.sizeZ / 2 }
    const l = findLanding(
      { sizeX: api.world.sizeX, sizeZ: api.world.sizeZ, cell: cellOf },
      { length: cfg.pierLength, clear: cfg.clear, near, accept: ({ x, z }) => api.walk.stand(x, z) !== null && (!s || !!routeToShop({ x, z })) },
    )
    if (!l) return null
    const y = api.world.surfaceY(l.x, l.z)
    for (const c of pierCells(l)) api.services.get('piers:deck').lay(c.x, y, c.z)
    // A sign beside the entrance, clear of the route out of the pier.
    const sx = l.x - 2 * l.dz
    const sz = l.z - 2 * l.dx
    if (cellOf(sx, sz) === 'sand' && api.placement.fits(sx, sz, { shore: true }) !== null)
      api.entities.spawn({
        name: 'Табличка у причала',
        transform: { x: sx + 0.5, y: api.world.surfaceY(sx, sz), z: sz + 0.5, rotY: Math.atan2(-l.dx, -l.dz) },
        model: { shape: 'voxel', ref: 'onboarding:sign', size: [1, 1, 1], color: '#c8875a', anchor: 'bottom' },
        blocker: { w: 1, d: 1, h: 1 },
      })
    return l
  }
  /** The sea's surface by the pier (its top water block, plus one). */
  const seaLevel = (l: Landing) => {
    const p = pierPoint(l, l.length + 1)
    const x = Math.floor(p.x)
    const z = Math.floor(p.z)
    let y = api.world.surfaceY(x, z)
    while (liquid(x, y + 1, z)) y++
    return liquid(x, y, z) ? y + 1 : api.world.surfaceY(l.x, l.z) - 0.4
  }
  return { stall, routeToShop, buildLanding, seaLevel }
}
