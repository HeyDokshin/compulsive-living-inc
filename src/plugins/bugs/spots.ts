/** Where insects live: a free flower, trunk or rock near the player, a cell of the ground or the water, and what it is to stand on. */
import type { Entity, PluginApi } from '@sdk'
import type { Footing } from '@shared/insectLegs'
import type { Trunk } from '@shared/insectBody'
import type { Config } from './config'
import { crestAt, crestOf, girthOf, sideAt, type Crest, type Girth } from './surface'

export const PLACES = ['flowers', 'trees', 'air', 'ground', 'rocks', 'water', 'beach'] as const
export type Place = (typeof PLACES)[number]

/** A place for one insect: where it is, and what is under its feet there. */
export interface Spot {
  x: number
  y: number
  z: number
  heading: number
  host: Entity | null
  on: Footing
  trunk: (Trunk & { y: number }) | null
  /** How thick its rock is. */
  rock: Girth | null
  /** The flower under it moves with the wind: it stands here, turned so. */
  sways: { x: number; y: number; z: number; rotY: number } | null
}

/** How near the ground a rock is measured, and from how low to how high a trunk is (blocks). */
const FOOT = 0.1
const BARK = { low: 0.3, high: 1.5, rows: 7 } as const

export function bugSpots(api: PluginApi, cfg: Config, rand: () => number) {
  const blocks = api.registry('blocks')
  /** Hosts an insect lives on already. */
  const taken = new Set<Entity>()

  // each look is measured once, when an insect first may come to one
  const measured = new Map<string, Girth | Crest | null | 'soon'>()
  const measure = <T extends Girth | Crest>(
    e: Entity,
    how: (solid: NonNullable<Awaited<ReturnType<PluginApi['render']['models']['solid']>>>) => T | null,
  ): T | null => {
    const m = e.model
    if (!m?.ref) return null
    const key = `${m.ref}|${m.scale ?? ''}`
    const got = measured.get(key)
    if (got !== undefined) return got === 'soon' ? null : (got as T | null)
    measured.set(key, 'soon')
    void api.render.models.solid(m).then((solid) => measured.set(key, solid && how(solid)))
    return null
  }
  const bark = (e: Entity) => measure(e, (s) => girthOf(s, BARK.low, BARK.high, BARK.rows, 'first'))
  const side = (e: Entity) => measure(e, (s) => girthOf(s, FOOT, FOOT, 1, 'last'))
  const head = (e: Entity) => measure(e, crestOf)

  /** The drawn ground: the blocks, the swell of the lawn, boards and snow on them. */
  const land = (x: number, z: number) => {
    const y = api.world.surfaceY(x, z)
    return y + api.render.ground.lift(x, z, y)
  }
  const ground: Footing = { curve: 0, height: land }
  const water: Footing = { curve: 0, height: (x, z) => api.render.water.surfaceAt(x, z) ?? land(x, z) }

  const wet = (x: number, z: number) => blocks.isTagged(api.world.getBlock(Math.floor(x), api.world.surfaceY(x, z), Math.floor(z)), '#core:liquid')
  /** May an insect of the ground (or of the water) be there, coming from this height? */
  const free = (x: number, z: number, y: number, afloat: boolean): boolean =>
    !api.world.blockerAt(Math.floor(x), Math.floor(z)) && wet(x, z) === afloat && (afloat || Math.abs(api.world.surfaceY(x, z) - y) <= 0.6)

  const near = (component: 'flower' | 'tree' | 'rock', px: number, pz: number, fits: (e: Entity) => unknown): Entity | null => {
    let found: Entity | null = null
    let n = 0
    for (const e of api.entities.query(component, 'transform')) {
      if (taken.has(e) || (component === 'tree' && !e.blocker)) continue
      const d = Math.hypot(e.transform.x - px, e.transform.z - pz)
      if (d < cfg.minSpawnDistance || d > cfg.radius || !fits(e)) continue
      // (any of them alike, without a list of them)
      if (rand() * ++n < 1) found = e
    }
    return found
  }

  const find = (place: Place, px: number, pz: number): Spot | null => {
    const heading = rand() * Math.PI * 2
    const spot = (x: number, y: number, z: number, on: Footing, more: Partial<Spot> = {}): Spot => ({
      x,
      y,
      z,
      heading,
      host: null,
      on,
      trunk: null,
      rock: null,
      sways: null,
      ...more,
    })
    if (place === 'flowers') {
      const e = near('flower', px, pz, head)
      if (!e) return null
      const { x, z, rotY } = e.transform!
      const crest = head(e)!
      const [s, c] = [Math.sin(rotY), Math.cos(rotY)]
      const foot = land(x, z)
      const { top, head: rim } = crest
      const on: Footing = {
        curve: 0,
        height: (wx, wz) => foot + crestAt(crest, (wx - x) * c - (wz - z) * s, (wx - x) * s + (wz - z) * c),
        edge: { a: x + rim.x * c + rim.z * s, b: z - rim.x * s + rim.z * c, r: rim.r },
      }
      const [hx, hz] = [x + top.x * c + top.z * s, z - top.x * s + top.z * c]
      const sways = api.registry('models').get(e.model!.ref!)?.plant?.still === false ? { x, y: foot, z, rotY } : null
      return spot(hx, on.height(hx, hz), hz, on, { host: e, sways })
    }
    if (place === 'trees') {
      const e = near('tree', px, pz, bark)
      if (!e) return null
      const { x, y, z, rotY } = e.transform!
      const girth = bark(e)!
      const curve = 1 / girth.mean
      const foot = y + api.render.ground.lift(x, z)
      const on: Footing = { curve, height: (a, b) => sideAt(girth, -a * curve - rotY, b - foot) - girth.mean }
      // on a side that is seen, looking up it or down
      const round = rand() * (Math.PI / 2)
      const up = foot + cfg.trunkLow + rand() * Math.max(0, cfg.trunkHigh - cfg.trunkLow)
      return spot(-round * girth.mean, up, foot, on, { host: e, trunk: { x, y: foot, z }, heading: rand() < 0.7 ? 0 : Math.PI })
    }
    if (place === 'rocks') {
      const e = near('rock', px, pz, side)
      if (!e) return null
      const { x, z } = e.transform!
      const girth = side(e)!
      // it comes out from under the rock
      const out = sideAt(girth, heading - e.transform!.rotY, FOOT) - 0.12
      const [sx, sz] = [x + Math.sin(heading) * out, z + Math.cos(heading) * out]
      return spot(sx, land(sx, sz), sz, ground, { host: e, rock: girth })
    }
    for (let i = 0; i < 6; i++) {
      const way = rand() * Math.PI * 2
      const d = cfg.minSpawnDistance + rand() * Math.max(0, cfg.radius - cfg.minSpawnDistance)
      const cx = Math.floor(px + Math.cos(way) * d)
      const cz = Math.floor(pz + Math.sin(way) * d)
      const [x, z] = [cx + 0.5, cz + 0.5]
      const y = api.world.surfaceY(cx, cz)
      if (y <= 0 || api.world.blockerAt(cx, cz)) continue
      if (place === 'water') {
        const kind = api.services.find('terrain:water')?.kindAt(cx, cz) ?? null
        if (wet(x, z) && (kind === 'river' || kind === 'pond')) return spot(x, water.height(x, z), z, water)
        continue
      }
      if (wet(x, z)) continue
      const block = api.world.getBlock(cx, y - 1, cz)
      const grass = blocks.isTagged(block, '#core:grassland')
      const sand = blocks.isTagged(block, '#core:beach')
      if ((place === 'ground' && grass) || (place === 'beach' && sand)) return spot(x, land(x, z), z, ground)
      if (place === 'air' && (grass || sand)) return spot(x, y + 1.3 + rand(), z, ground)
    }
    return null
  }

  return { find, ground, land, free, taken, side: (rock: Girth, angle: number) => sideAt(rock, angle, FOOT) }
}
