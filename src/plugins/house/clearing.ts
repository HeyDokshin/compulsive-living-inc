/**
 * Making room in the house: things where stairs or a door now are (an island from before them, a bigger house, a
 * new room) go to the nearest free place of the room, with what stands on them; pictures behind them, to the
 * nearest free wall. No place: they stay.
 */
import type { Entity, PluginApi } from '@sdk'
import { approach, nearest, nearestClear, windowsOf, type Cell, type RoomPlan, type Steps } from './room'

interface Deps<R extends string> {
  plan(room: R): RoomPlan
  /** The stairs of the room. */
  flights(room: R): Steps[]
  /** Where one steps in at each of its doors. */
  doorSteps(room: R): Cell[]
  /** Wall cells nothing may hang on: behind the stairs, and the doors themselves. */
  hidden(room: R): Cell[]
}

export function roomMaker<R extends string>(api: PluginApi, d: Deps<R>) {
  const decor = () => api.services.get('decor:pieces')
  return (room: R) => {
    const p = d.plan(room)
    const a = api.interiors.area(room)
    const all = d.flights(room)
    const steps = d.doorSteps(room)
    if (!all.length && !steps.length) return
    const on = (cells: ReadonlyArray<Cell>, x: number, z: number) => cells.some((c) => c.x === x && c.z === z)
    const taken = all.flatMap((st) => (st.landing ? [...st.cells, st.landing] : st.cells))
    // (nor may furniture shut them off)
    const shut = [...taken, ...all.flatMap(approach), ...steps]
    const walls = d.hidden(room)
    const panes = windowsOf(p, walls)
    const things = [...api.entities.query('transform')].filter((e) => !e.player && api.interiors.roomAt(e.transform.x, e.transform.z) === room)
    const cellOf = (e: Entity) => ({ x: Math.floor(e.transform!.x) - a.x, z: Math.floor(e.transform!.z) - a.z })
    const layer = (e: Entity) => (e.decor ? decor().get(e.decor.piece)?.layer : undefined)
    const move = (e: Entity, to: Cell) => {
      e.transform!.x = a.x + to.x + 0.5
      e.transform!.z = a.z + to.z + 0.5
      api.world.updateBlocker(e)
    }
    const free = (x: number, z: number) => decor().freeCell(a.x + x, a.z + z) !== null
    // furniture first (what stands on it goes along), then rugs and what lies about
    for (const e of things.sort((m, n) => Number(layer(n) === 'floor') - Number(layer(m) === 'floor'))) {
      const c = cellOf(e)
      const kind = layer(e)
      if (kind === 'wall') {
        if (!on(walls, c.x, c.z)) continue
        const hung = (x: number, z: number) => things.some((o) => o !== e && layer(o) === 'wall' && cellOf(o).x === x && cellOf(o).z === z)
        const corner = (x: number, z: number) => (x === p.x0 || x === p.x0 + p.w - 1) && (z === p.z0 || z === p.z0 + p.d - 1)
        const to = nearest(c.x, c.z, p, (x, z) => p.kindAt(x, z) === 'wall' && !corner(x, z) && !on(walls, x, z) && !on(panes, x, z) && !hung(x, z))
        if (!to) continue
        move(e, to)
        // facing into the room from whichever wall it is now
        e.transform!.rotY = to.z === p.z0 ? 0 : to.z === p.z0 + p.d - 1 ? Math.PI : to.x === p.x0 ? Math.PI / 2 : -Math.PI / 2
      } else if (on(kind === 'floor' ? shut : taken, c.x, c.z)) {
        const rug = (x: number, z: number) => things.some((o) => layer(o) === 'rug' && cellOf(o).x === x && cellOf(o).z === z)
        // (furniture never to another place that must stay clear)
        const to = nearestClear(c.x, c.z, p, kind === 'floor' ? shut : taken, (x, z) => free(x, z) && (kind !== 'rug' || !rug(x, z)))
        if (!to) continue
        if (kind === 'floor') decor().shift(e, a.x + to.x + 0.5, a.z + to.z + 0.5)
        else move(e, to)
      }
    }
  }
}
