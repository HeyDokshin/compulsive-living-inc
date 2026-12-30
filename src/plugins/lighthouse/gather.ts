/**
 * The island gathers at the lighthouse (HEY-325): on the evening of its night, as the player comes to the cape, whoever
 * lives here walks there, in bed or not, and Капа and Мира are there already. When the player leaves, they go home.
 *
 * Nobody waits for the walkers: a cape may be out of a neighbour's reach. `all` puts everybody in their places at once.
 */
import type { Entity, PluginApi } from '@sdk'
import type { setupEfim } from './efim'
import type { Cfg } from './config'
import { around, berthOf, standing, type Berth, type Spot } from './nightPlaces'

/** What they do there (`villagers:activities`). */
const DOING = 'lighthouse:night'
/** Later than those who send neighbours for a walk (`projects`). */
const LAST = { priority: 20 }
/** Cells there have to be: the door's, the player's, Efim's, Капа's and Мира's. */
const ROOM = 5
/** How often it is looked where the player is (s). */
const LOOK = 1
/** The story's own people who are there. */
export const HOSTS = ['kapa', 'mira'] as const
export type Host = (typeof HOSTS)[number]

export interface Places {
  door: Spot
  /** Where the player stands, and Efim when he has come. */
  hub: Spot
  efim: Spot
  hosts: Record<Host, Spot>
  /** Of each neighbour (a villager's id). */
  guests: Map<string, Spot>
  berth: Berth | null
  /** A way from there (from somewhere further off, without a boat) to Efim's place. */
  way: Spot[]
}

interface Deps {
  cfg: Cfg['night']
  /** Tonight is the night: it is evening, and the story has come to it. */
  due(): boolean
  evening(): boolean
  tower(): Entity | undefined
  /** The cell at the door, and the one where Efim lives from then on: nobody is on it when he comes to stand there. */
  post: ReturnType<typeof setupEfim>['post']
}

export function setupGathering(api: PluginApi, d: Deps) {
  const { cfg } = d
  const bond = () => api.services.find('villagers:bond')
  const people = () => api.services.find('visitors:people')
  let places: Places | null = null
  /** The night has been, and they are still at it. */
  let lingering = false
  /** Who lived here when the places were given out. */
  let given = ''
  const living = () => bond()?.ids().sort().join() ?? ''
  /** Put there because they were late: their own legs may not bring them back. */
  const brought = new Set<string>()

  /** `only`: of the neighbours, these. null: there is no room before the door (the player has built it up). */
  const layOut = (only: (id: string) => boolean = () => true): Places | null => {
    const tower = d.tower()
    const { door, at: home } = tower ? d.post(tower) : { door: null, at: null }
    if (!door) return null
    const stand = (x: number, z: number) => api.walk.stand(x, z)
    const cells = around(door, stand, cfg.reach)
    if (cells.length < ROOM) return null
    const ids = seated().filter(only)
    // (on the narrowest of capes there is no cell to spare for it)
    const kept = cells.length > ROOM + ids.length ? [home] : []
    const near = (to: Spot, not: Spot[]) =>
      [...cells]
        .sort((a, b) => Math.hypot(a.x - to.x, a.z - to.z) - Math.hypot(b.x - to.x, b.z - to.z))
        .find((c) => !not.some((n) => n.x === c.x && n.z === c.z)) ?? door
    const hub = near({ x: door.x, z: door.z + 1 }, [door, ...kept])
    const efim = near({ x: hub.x + 1, z: hub.z }, [door, hub, ...kept])
    const sea = api.services.find('terrain:water')
    const { sizeX, sizeZ } = api.world
    const wet = (x: number, z: number) => x < 0 || z < 0 || x >= sizeX || z >= sizeZ || sea?.kindAt(x, z) === 'sea'
    const low = (c: Spot) => {
      const y = stand(c.x, c.z)
      return y !== null && y - seaLevel(api, c) <= cfg.boat.climb
    }
    const berth = sea ? berthOf(cells, wet, low, cfg.boat) : null
    const from = berth?.shore ?? cells.at(-1)!
    const way = api.walk.path(from, { to: efim }) ?? []
    const taken = [door, hub, efim, ...kept]
    const kapa = near({ x: hub.x - 1, z: hub.z }, taken)
    const mira = near({ x: hub.x - 1, z: hub.z + 1 }, [...taken, kapa])
    const spots = standing(cells, hub, [...taken, kapa, mira], [...way, from], ids.length)
    const guests = new Map(spots.map((c, i) => [ids[i]!, c]))
    return { door, hub, efim, hosts: { kapa, mira }, guests, berth, way }
  }
  /**
   * The neighbours, those with the best places first: who has something of Efim's to give back, then friends; and of the
   * rest those made in one piece, who cost the picture less than those put together of parts.
   */
  const seated = (): string[] => {
    const b = bond()
    if (!b) return []
    const firsts = new Set(
      api
        .findRegistry('lighthouse:guests')
        ?.all()
        .filter((g) => g.first)
        .map((g) => g.villager),
    )
    const rank = (id: string) => {
      return firsts.has(id) ? -100 : -(b.get(id)?.hearts ?? 0) - (b.def(id)?.skin ? 10 : 0)
    }
    return b.ids().sort((x, y) => rank(x) - rank(y) || (x < y ? -1 : 1))
  }

  const face = (from: Spot, to: { x: number; z: number }) => Math.atan2(to.x - from.x - 0.5, to.z - from.z - 0.5)
  const host = (id: Host, at: Spot, to: { x: number; z: number }) =>
    people()?.put(id, { x: at.x + 0.5, y: api.walk.floorAt(at.x + 0.5, at.z + 0.5), z: at.z + 0.5, rotY: face(at, to) }, { stay: true })

  /** `seen`: the player is there and sees it: nobody is gone from one moment to the next, they go by themselves. */
  const end = (seen = false) => {
    if (!seen) home()
    if (places)
      for (const id of HOSTS)
        if (seen) people()?.release(id)
        else people()?.dismiss(id)
    places = null
    lingering = false
  }
  const home = () => {
    for (const id of brought) bond()?.put(id)
    brought.clear()
  }
  const begin = (only?: (id: string) => boolean): Places | null => {
    given = living()
    const next = layOut(only)
    // (no room before the door any more: whoever is there goes home)
    if (!next) end(true)
    return (places = next)
  }

  api.findRegistry('villagers:activities')?.register({
    id: DOING,
    place: ({ id }) => {
      const to = places?.guests.get(id)
      const t = d.tower()?.transform
      return to ? { to, ...(t && { face: { x: t.x, z: t.z } }) } : null
    },
  })
  api.hooks.tap('villagers:activity', (what, { id }) => (places?.guests.has(id) ? DOING : what), LAST)
  api.events.on('session:started', () => {
    // (whom the save has standing here: visitors are none of a save's, and a neighbour may have no way home on foot)
    places = null
    lingering = false
    brought.clear()
    const t = d.tower()?.transform
    const b = bond()
    if (!t || !b || d.due()) return
    for (const id of b.ids()) {
      const at = b.body(id)?.transform
      if (at && Math.hypot(at.x - t.x, at.z - t.z) < cfg.reach + 2) b.put(id)
    }
  })
  let look = 0
  api.systems.add({
    id: 'gathering',
    outdoors: true,
    phase: 'frame',
    run: ({ dt }) => {
      if ((look -= dt) > 0 || !api.control.free) return
      look = LOOK
      const p = api.entities.player()?.transform
      const t = d.tower()?.transform
      const far = p && t ? Math.hypot(p.x - t.x, p.z - t.z) : Infinity
      if (places) {
        if (far > cfg.leave || !d.evening() || !(lingering || d.due())) end(far <= cfg.leave)
        // (somebody has moved in, or away)
        else if (!lingering && living() !== given) begin()
      } else if (brought.size && far > cfg.leave) home()
      else if (far < cfg.come && d.due() && begin()) for (const id of HOSTS) host(id, places!.hosts[id], places!.hub)
    },
  })

  return {
    /**
     * Everybody in their places now, wherever they were (`only`: of the neighbours, these). The places are given out anew:
     * things may have been put down on the cape since. null: there is no room for them.
     */
    all(only?: (id: string) => boolean): Places | null {
      const at = begin(only)
      const b = bond()
      if (!at) return null
      for (const [id, c] of at.guests) {
        const t = b?.body(id)?.transform
        if (!t || Math.hypot(t.x - c.x - 0.5, t.z - c.z - 0.5) < 0.6) continue
        if (b!.put(id, c)) brought.add(id)
      }
      for (const id of HOSTS) host(id, at.hosts[id], at.hub)
      return at
    },
    /** They stay a while after it, until the player goes. */
    linger: () => void (lingering = true),
  }
}

/** The height of the sea by a cell of the shore (as high as its own ground, if there is none). */
export function seaLevel(api: PluginApi, c: Spot): number {
  const liquid = (x: number, y: number, z: number) => api.registry('blocks').isTagged(api.world.getBlock(x, y, z), '#core:liquid')
  for (let r = 1; r <= 3; r++)
    for (const [dx, dz] of [
      [r, 0],
      [-r, 0],
      [0, r],
      [0, -r],
    ] as const) {
      const [x, z] = [c.x + dx, c.z + dz]
      let y = api.world.surfaceY(x, z)
      while (liquid(x, y + 1, z)) y++
      if (liquid(x, y, z)) return y + 1
    }
  return api.world.surfaceY(c.x, c.z)
}
