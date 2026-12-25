/** Lanterns sway, fires lick, a clock's hands show the game's time: only the nearest few, and only in the place one is in. */
import { describe, expect, it } from 'vitest'
import { hang, handAngle, MovingConfig, setupMoving, type Moves } from '../../../src/plugins/decor/moving'

const LAMP: Moves = { lantern: { as: 'sway', shows: 0 } }
const CLOCK: Moves = { hour: { as: 'hour', shows: 10 }, minute: { as: 'minute', shows: 10 } }

function island(pieces: Array<{ moves: Moves; x: number }>, cfg: Partial<MovingConfig> = {}) {
  const turned = new Map<number, Record<string, [number, number, number]>>()
  const all = pieces.map((p, id) => ({ id, decor: { piece: String(id) }, transform: { x: p.x, y: 0, z: 0, rotY: 0 } }))
  const here = { hour: 10, target: { x: 0, z: 0 }, room: null as string | null }
  let run = (_: { dt: number }) => {}
  const api = {
    entities: { query: () => all, has: (e: object) => all.includes(e as never) },
    systems: { add: (s: { run: typeof run }) => void (run = s.run) },
    interiors: {
      get current() {
        return here.room
      },
      roomAt: (x: number) => (x > 100 ? 'house' : null),
    },
    time: {
      get hour() {
        return here.hour
      },
    },
    render: {
      camera: { target: here.target },
      weather: { gust: () => 1, direction: [1, 0] },
      views: {
        turn: (e: { id: number }, part: string | null, x = 0, y = 0, z = 0) => {
          if (part === null) turned.delete(e.id)
          else turned.set(e.id, { ...turned.get(e.id), [part]: [x, y, z] })
        },
      },
    },
  }
  setupMoving(api as never, { ...MovingConfig.parse({}), ...cfg }, (id) => pieces[Number(id)])
  const wait = (seconds: number) => {
    for (let t = 0; t < seconds; t += 0.05) run({ dt: 0.05 })
  }
  return { turned, here, wait, all }
}

describe('parts that move', () => {
  it('go for the nearest few alone; the others stay in one draw with their likes', () => {
    const { turned, here, wait } = island(
      [1, 2, 3, 4, 50].map((x) => ({ moves: LAMP, x })),
      { most: 2, reach: 10 },
    )
    wait(2)
    expect([...turned.keys()]).toEqual([0, 1])
    here.target.x = 4.4
    wait(3)
    expect([...turned.keys()].sort()).toEqual([2, 3])
  })

  it('come to rest before they are put back', () => {
    const { turned, here, wait } = island([{ moves: LAMP, x: 1 }], { ease: 1 })
    wait(3)
    here.target.x = 500
    wait(1.4)
    expect(Math.abs(turned.get(0)?.lantern?.[2] ?? 0)).toBeLessThan(0.05)
    wait(1)
    expect(turned.size).toBe(0)
  })

  it('forget a piece that was taken', () => {
    const { turned, wait, all } = island([{ moves: LAMP, x: 1 }])
    wait(1)
    turned.clear()
    all.length = 0
    wait(1)
    expect(turned.size).toBe(0)
  })

  it('show the time on every clock of the room, however many things move', () => {
    const { turned, here, wait } = island([{ moves: CLOCK, x: 30 }], { most: 0 })
    here.hour = 13.25
    wait(0.1)
    expect(turned.get(0)!.hour![2]).toBeCloseTo((-3.25 * Math.PI) / 6)
    expect(turned.get(0)!.minute![2]).toBeCloseTo(-3.25 * 2 * Math.PI)
  })

  it('show the time as soon as one comes into the room', () => {
    const { turned, here, wait } = island([{ moves: CLOCK, x: 200 }], { every: 5 })
    wait(0.1)
    expect(turned.size).toBe(0)
    here.room = 'house'
    here.hour = 12
    wait(0.05)
    expect(turned.get(0)!.hour![2]).toBeCloseTo(-Math.PI / 3)
  })
})

describe('how they lean', () => {
  it('downwind, whichever way the thing is turned', () => {
    // what hangs at (0, -1, 0) goes to +x by a turn round z, to -z by one round x
    const straight = hang({ x: 0, y: 0, z: 0 }, 0.2, 0, 1, 0)
    expect(straight.x).toBeCloseTo(0)
    expect(straight.z).toBeCloseTo(0.2)
    const quarter = hang({ x: 0, y: 0, z: 0 }, 0.2, Math.PI / 2, 1, 0)
    // (its own +z looks along the island's +x now)
    expect(quarter.x).toBeCloseTo(-0.2)
    expect(quarter.z).toBeCloseTo(0)
  })

  it('a hand goes clockwise from what it was drawn at', () => {
    expect(handAngle('hour', 11, 10)).toBeCloseTo(-Math.PI / 6)
    expect(handAngle('minute', 10.25, 10)).toBeCloseTo(-Math.PI / 2)
  })
})
