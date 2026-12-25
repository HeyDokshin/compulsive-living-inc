/** Every room of the player's own house can be furnished: things are put down there and pushed about, but not before the door. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { GamePlugin } from '../../src/engine/Game'
import { headless } from '../../src/engine/headless/HeadlessGame'
import type { InteractionContext, InteractionDef } from '../../src/engine/interact/Interactions'
import { ROOMS, SIDE_ROOM } from '../../src/plugins/house/ids'
import type { Services } from '../../src/sdk'

const plugins = Object.values(import.meta.glob<{ default: GamePlugin }>('../../src/plugins/*/index.{ts,tsx}', { eager: true })).map((m) => m.default)
const contentFiles = import.meta.glob<string>('../../content/**/*.json5', { eager: true, query: '?raw', import: 'default' })
const configFiles = import.meta.glob<string>('../../config/*.json5', { eager: true, query: '?raw', import: 'default' })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 12))
})
afterEach(() => void vi.useRealTimers())

it('the hall, the attic, the basement and the rooms at the sides take furniture', async () => {
  const game = await headless({ plugins, contentFiles, configFiles, island: { seed: 5 } })
  const service = <K extends keyof Services>(name: K) => game.services.get<Services[K]>(name)
  const me = game.entities.world.entities.find((e) => e.player)!
  const at = me.transform!
  const run = (args: string[]) =>
    game.commands
      .all()
      .find((c) => c.name === 'house')!
      .run(args, {} as never)
  run(['level', '3'])
  run(['basement'])
  service('economy:wallet').add(1_000_000)
  const works = service('house:works')
  for (const side of works.sideRooms()) {
    for (const c of side.cost.items) service('items:inventory').add(me, c.item, c.count, { quiet: true })
    expect(works.addRoom(side.side), side.id).toBe('ok')
  }
  expect(
    works
      .sideRooms()
      .map((r) => r.id)
      .sort(),
  ).toEqual(Object.values(SIDE_ROOM).sort())

  const pieces = service('decor:pieces')
  const put = game.registries.get('interactions').get('decor:place') as unknown as InteractionDef
  const offered = (x: number, z: number, y: number) => {
    Object.assign(at, { x: x + 0.5, y, z: z + 1.5 })
    return put.when!({ actor: me, held: 'decor:stool_natural', x, z, y, entities: [] } as unknown as InteractionContext)
  }
  for (const room of ROOMS) {
    game.interiors.enter(room, { ...at })
    game.transit.openSpace(room)
    game.events.emit('interior:changed', { id: room })
    const area = game.interiors.area(room)
    const free: Array<{ x: number; z: number; y: number }> = []
    let doorstep = 0
    for (let x = area.x; x < area.x + area.w; x++)
      for (let z = area.z; z < area.z + area.d; z++) {
        const y = pieces.freeCell(x, z)
        if (y !== null) free.push({ x, z, y })
        else if (game.hooks.run('place:blocked', false, { x, y: game.world.surfaceY(x, z), z })) {
          doorstep++
          expect(offered(x, z, game.world.surfaceY(x, z)), `${room}: before the door`).toBeFalsy()
        }
      }
    expect(free.length, `${room}: free cells`).toBeGreaterThan(0)
    expect(doorstep, `${room}: cells kept free`).toBeGreaterThan(0)
    const cell = free.find((c) => offered(c.x, c.z, c.y))
    expect(cell, `${room}: somewhere to put a stool`).toBeDefined()
    const stool = pieces.place('decor:stool', 'natural', cell!.x, cell!.z)
    expect(stool, room).not.toBeNull()
    expect(pieces.pushable(cell!.x, cell!.z), `${room}: the stool can be pushed`).toBe(stool)
  }

  // what is not the player's own stays as it is
  game.interiors.enter('museum:hall', { ...at })
  const hall = game.interiors.area('museum:hall')
  for (let x = hall.x; x < hall.x + hall.w; x++) for (let z = hall.z; z < hall.z + hall.d; z++) expect(offered(x, z, 5)).toBeFalsy()
}, 60_000)
