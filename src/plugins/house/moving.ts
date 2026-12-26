/**
 * What happens to the furniture when its room changes: it goes out with the walls it stands by as a room grows, and in a
 * tent it stands where the cloth is high enough. Nothing is ever lost: what finds no place goes to the pockets or a chest,
 * and stays where it was if they are full.
 */
import { registerStrings, t, type Entity, type PluginApi } from '@sdk'
import { HOME, ROOMS, type Room } from './ids'
import { moveToWall, type Cell, type RoomPlan } from './room'

registerStrings('ru', {
  'house.tent.pocketed': '{name}: под скатами палатки не поместилось и ждёт в карманах.',
  'house.tent.chested': '{name}: под скатами палатки не поместилось и ждёт в сундуке.',
  'house.tent.noFinish': 'К парусине обои не клеятся, да и пол тут — трава под ковриком. Дождёмся хижины!',
})
registerStrings('en', {
  'house.tent.pocketed': '{name}: too big for the slopes of the tent, waiting in your pockets.',
  'house.tent.chested': '{name}: too big for the slopes of the tent, waiting in the chest.',
  'house.tent.noFinish': 'Wallpaper won\u2019t stick to canvas, and the floor here is grass under a mat. Let\u2019s wait for the hut!',
})

/** The floor a thing takes (area cells). */
export interface Taken {
  x0: number
  z0: number
  x1: number
  z1: number
}

/** Nearer to a wall than this (blocks), furniture stands by it. */
const BY = 0.6
/** A picture needs so much of the wall over the floor (blocks). */
const HUNG = 2

/**
 * How far a thing goes when its room grows: out with the wall it stands by (with both, in a corner), so that a bed stays in
 * its corner. What stands in the middle, or reaches from wall to wall, stays.
 */
export function outward(from: RoomPlan, to: RoomPlan, r: Taken): Cell {
  const along = (lo: number, hi: number, a0: number, a1: number, b0: number, b1: number) => {
    const low = lo - (a0 + 1) < BY
    const high = a1 - 1 - hi < BY
    return low === high ? 0 : low ? b0 - a0 : b1 - a1
  }
  return {
    x: along(r.x0, r.x1, from.x0, from.x0 + from.w, to.x0, to.x0 + to.w),
    z: along(r.z0, r.z1, from.z0, from.z0 + from.d, to.z0, to.z0 + to.d),
  }
}

const meet = (a: Taken, b: Taken) => a.x0 < b.x1 - 0.01 && b.x0 < a.x1 - 0.01 && a.z0 < b.z1 - 0.01 && b.z0 < a.z1 - 0.01

interface Deps {
  plan(room: Room): RoomPlan
  /** The top of the floors. */
  floorY: number
  /** Home is a tent. */
  tent(): boolean
}

export function setupMoving(api: PluginApi, d: Deps) {
  const decor = () => api.services.get('decor:pieces')
  const areaOf = (room: Room) => api.interiors.area(room)
  const layerOf = (e: Entity) => decor().get(e.decor!.piece)?.layer ?? 'floor'
  const inRoom = (room: Room) => [...api.entities.query('decor', 'transform')].filter((e) => api.interiors.roomAt(e.transform.x, e.transform.z) === room)
  const move = (e: Entity, x: number, z: number) => {
    e.transform!.x = x
    e.transform!.z = z
    api.world.updateBlocker(e)
  }

  /** The rooms grew from what they `before` were: pictures and shelves go out with their walls, so does furniture that stood by them. */
  const grow = (before: readonly RoomPlan[]) => {
    ROOMS.forEach((room, i) => {
      const from = before[i]!
      const to = d.plan(room)
      if (from.x0 === to.x0 && from.z0 === to.z0 && from.w === to.w && from.d === to.d) return
      const a = areaOf(room)
      const all = inRoom(room)
      for (const e of all) {
        if (layerOf(e) !== 'wall') continue
        const at = moveToWall(from, to, Math.floor(e.transform!.x) - a.x, Math.floor(e.transform!.z) - a.z)
        if (at) move(e, a.x + at.x + 0.5, a.z + at.z + 0.5)
      }
      const rect = (e: Entity): Taken => {
        const r = decor().rect(e)
        return { x0: r.x0 - a.x, z0: r.z0 - a.z, x1: r.x1 - a.x, z1: r.z1 - a.z }
      }
      const floor = all.filter((e) => layerOf(e) === 'floor')
      const tops = all.filter((e) => layerOf(e) === 'top')
      for (const e of [...floor, ...all.filter((o) => layerOf(o) === 'rug')]) {
        const r = rect(e)
        const by = outward(from, to, r)
        if (!by.x && !by.z) continue
        const next = { x0: r.x0 + by.x, z0: r.z0 + by.z, x1: r.x1 + by.x, z1: r.z1 + by.z }
        if (layerOf(e) === 'floor' && floor.some((o) => o !== e && meet(next, rect(o)))) continue
        const { x, z } = e.transform!
        // (what stands on it goes along)
        for (const o of layerOf(e) === 'floor' ? tops : [])
          if (Math.hypot(o.transform!.x - x, o.transform!.z - z) < 0.25) move(o, o.transform!.x + by.x, o.transform!.z + by.z)
        move(e, x + by.x, z + by.z)
      }
    })
  }

  // --- under the slopes of a tent -----------------------------------------------------------------------------------
  const cloth = (x0: number, x1: number) => {
    const p = d.plan(HOME)
    const a = areaOf(HOME)
    return api.services.get('rooms:kit').underCloth({ x0: a.x + p.x0, z0: a.z + p.z0, w: p.w, d: p.d }, x0, x1)
  }
  /** Where something hangs in a tent: on the cloth at the back, where it goes straight up. */
  const hangs = (x: number, z: number) => Math.floor(z) === areaOf(HOME).z + d.plan(HOME).z0 && cloth(Math.floor(x), Math.floor(x) + 1) >= HUNG
  api.hooks.tap('decor:fits', (ok, { piece, x, y, z, w }) => {
    if (!ok || !d.tent() || api.interiors.roomAt(x, z) !== HOME || piece.layer === 'rug') return ok
    if (piece.layer === 'wall') return hangs(x, z)
    return cloth(x - w / 2, x + w / 2) >= y - d.floorY + (piece.tall ?? 0)
  })
  const fits = (e: Entity) => {
    const piece = decor().get(e.decor!.piece)
    const r = decor().rect(e)
    return !piece || api.hooks.run('decor:fits', true, { piece, x: e.transform!.x, y: e.transform!.y, z: e.transform!.z, w: r.x1 - r.x0 })
  }

  const nameOf = (id: string) => t(api.registry('items').get(id)?.name ?? id)
  /** Into the pockets, or a chest of the house. False: both are full, it stays. */
  const store = (e: Entity): boolean => {
    const what = e.decor!
    const id = decor().itemId(what.piece, what.variant, what.pattern)
    const player = api.entities.player()
    let into = ''
    if (player && api.services.get('items:inventory').add(player, id, 1, { quiet: true, finish: what.finish }) === 0) into = 'house.tent.pocketed'
    else
      for (const chest of inRoom(HOME)) {
        const slots = chest.storage?.slots
        const at = slots?.indexOf(null) ?? -1
        if (!slots || at < 0) continue
        api.entities.set(chest, 'storage', { slots: slots.map((s, i) => (i === at ? { id, count: 1, ...(what.finish ? { finish: what.finish } : {}) } : s)) })
        into = 'house.tent.chested'
        break
      }
    if (!into) return false
    api.entities.despawn(e)
    api.ui.notify(t(into, { name: nameOf(id) }), { icon: '⛺' })
    return true
  }

  /** The room is there and is a tent: what does not fit where it is finds a place (an island from before the slopes, a thing on a lower table). */
  const tidy = () => {
    if (!d.tent()) return
    const p = d.plan(HOME)
    const a = areaOf(HOME)
    const all = inRoom(HOME)
    const hung = new Set(all.filter((e) => layerOf(e) === 'wall' && fits(e)).map((e) => Math.floor(e.transform!.x)))
    for (const e of all) {
      if (layerOf(e) !== 'wall' || fits(e)) continue
      let to: number | null = null
      for (let x = a.x + p.x0 + 1; x < a.x + p.x0 + p.w - 1; x++) if (to === null && !hung.has(x) && hangs(x + 0.5, a.z + p.z0)) to = x
      if (to === null) {
        store(e)
        continue
      }
      hung.add(to)
      move(e, to + 0.5, a.z + p.z0 + 0.5)
      e.transform!.rotY = 0
    }
    for (const e of all) {
      const layer = layerOf(e)
      if ((layer !== 'floor' && layer !== 'top') || !api.entities.has(e) || fits(e)) continue
      const { x, z } = e.transform!
      const base = layer === 'top' ? all.find((o) => layerOf(o) === 'floor' && Math.hypot(o.transform!.x - x, o.transform!.z - z) < 0.25) : e
      const spots: Array<{ x: number; z: number }> = []
      for (let i = 1.5; i <= p.w - 1.5; i += 0.5) for (let j = 1.5; j <= p.d - 1.5; j += 0.5) spots.push({ x: a.x + p.x0 + i, z: a.z + p.z0 + j })
      spots.sort((m, n) => Math.hypot(m.x - x, m.z - z) - Math.hypot(n.x - x, n.z - z))
      // (a table goes with what stands on it)
      if (!base || !spots.some((s) => decor().shift(base, s.x, s.z))) store(e)
    }
  }
  return { grow, tidy }
}
