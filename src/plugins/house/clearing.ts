/**
 * Making room in the house: things where stairs or a door now are (an island from before them, a bigger house, a
 * new room) go to the nearest free place of the room, with what stands on them; pictures behind them, to the
 * nearest free wall. No place: they stay.
 */
import type { Entity, PluginApi } from '@sdk'
import { approach, nearest, nearestClear, windowsOf, type Cell, type RoomPlan, type Steps } from './room'

/** A piece that only touches the next cell doesn't stand in it. */
const EDGE = 0.01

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
      } else if (kind === 'floor') {
        // (all the cells it stands on: a bed is longer than one)
        const r = decor().rect(e)
        const cells: Cell[] = []
        for (let x = Math.floor(r.x0 + EDGE); x < r.x1 - EDGE; x++)
          for (let z = Math.floor(r.z0 + EDGE); z < r.z1 - EDGE; z++) cells.push({ x: x - a.x, z: z - a.z })
        if (!cells.some((o) => on(shut, o.x, o.z))) continue
        const { x, z } = e.transform!
        // the nearest place that takes all of it
        const ways: Cell[] = []
        for (let dx = p.x0 - c.x; dx < p.x0 + p.w - c.x; dx++) for (let dz = p.z0 - c.z; dz < p.z0 + p.d - c.z; dz++) ways.push({ x: dx, z: dz })
        ways.sort((m, n) => m.x ** 2 + m.z ** 2 - n.x ** 2 - n.z ** 2 || m.z - n.z || m.x - n.x)
        const clear = (o: Cell) => p.kindAt(o.x, o.z) === 'floor' && !on(shut, o.x, o.z)
        ways.some((w) => cells.every((o) => clear({ x: o.x + w.x, z: o.z + w.z })) && decor().shift(e, x + w.x, z + w.z))
      } else if (on(taken, c.x, c.z)) {
        const rug = (x: number, z: number) => things.some((o) => layer(o) === 'rug' && cellOf(o).x === x && cellOf(o).z === z)
        const to = nearestClear(c.x, c.z, p, taken, (x, z) => free(x, z) && (kind !== 'rug' || !rug(x, z)))
        if (to) move(e, to)
      }
    }
  }
}
