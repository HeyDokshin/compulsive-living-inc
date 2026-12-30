/** Making room at a new door: what stands on its step goes to a free cell of the floor, to the middle of it. */
import { describe, expect, it } from 'vitest'
import { roomMaker } from '../../../src/plugins/house/clearing'
import { doorOn, stepIn } from '../../../src/plugins/house/doors'
import { planRoom } from '../../../src/plugins/house/room'
import type { Entity, PluginApi } from '../../../src/sdk'
import { nothing } from '../../helpers/fakeApi'

const AREA = { x: 100, z: 200, w: 16, d: 16 }

function room() {
  const p = planRoom(8, 8)
  const things: Entity[] = []
  const shifts: Array<[number, number]> = []
  const cellOf = (e: Entity) => ({ x: Math.floor(e.transform!.x) - AREA.x, z: Math.floor(e.transform!.z) - AREA.z })
  const decor = {
    get: () => ({ layer: 'floor' }),
    rect: ({ transform: t }: Entity) => ({ x0: t!.x - 0.5, x1: t!.x + 0.5, z0: t!.z - 0.5, z1: t!.z + 0.5 }),
    freeCell: (x: number, z: number) => (things.some((e) => Math.floor(e.transform!.x) === x && Math.floor(e.transform!.z) === z) ? null : 5),
    shift: (e: Entity, x: number, z: number) => {
      shifts.push([x, z])
      Object.assign(e.transform!, { x, z })
      return [e]
    },
  }
  const base = {
    entities: { query: () => things },
    interiors: { roomAt: () => 'hall', area: () => AREA },
    services: { get: () => decor },
  }
  const api = new Proxy(base as object, { get: (o, k) => (k in o ? o[k as never] : nothing) }) as unknown as PluginApi
  const step = stepIn(p, 'back')
  const make = roomMaker<string>(api, { plan: () => p, flights: () => [], doorSteps: () => [step], hidden: () => [doorOn(p, 'back')] })
  const put = (x: number, z: number) => {
    const e = { decor: { piece: 'decor:chair', variant: 'natural' }, transform: { x: AREA.x + x + 0.5, y: 5, z: AREA.z + z + 0.5, rotY: 0 } } as Entity
    things.push(e)
    return e
  }
  return { p, step, make, put, shifts, cellOf }
}

describe('making room at a new door', () => {
  it('a chair on the step goes to the middle of a free floor cell next to it', () => {
    const { p, step, make, put, shifts, cellOf } = room()
    const chair = put(step.x, step.z)
    make('hall')
    expect(shifts).toHaveLength(1)
    const at = cellOf(chair)
    expect(at).not.toEqual(step)
    expect(p.kindAt(at.x, at.z)).toBe('floor')
    expect(Math.abs(at.x - step.x) + Math.abs(at.z - step.z)).toBe(1)
    // (the middle of the cell: a thing on a corner stands in four cells at once)
    expect([chair.transform!.x % 1, chair.transform!.z % 1]).toEqual([0.5, 0.5])
  })

  it('what stands elsewhere stays', () => {
    const { step, make, put, shifts } = room()
    put(step.x - 2, step.z + 2)
    make('hall')
    expect(shifts).toEqual([])
  })
})
