/** What the island office orders for the house: the next house, the basement, and wings on the sides of its rooms. */
import { payable, type Cost } from '@shared/cost'
import { registerStrings, t, type PluginApi } from '@sdk'
import type { HouseConfig } from './config'
import type { HouseState, LevelDef } from './index'
import { ATTIC, BASEMENT, ROOM_NAMES, SIDE_ROOM, type Room } from './ids'
import { mayOrder, type RoomPlan } from './room'
import { mayExtend, noWings, SIDES, wingCost, type Side } from './wings'

export interface RoomInfo {
  id: string
  name: string
  /** Its size now, walls and wings included. */
  w: number
  d: number
  /** What one more wing costs on this floor. */
  cost: Cost
  /** 'tent': a tent has no wings. */
  sides: Array<{ side: Side; may: ReturnType<typeof mayExtend> | 'tent' }>
}

export interface SideRoomInfo {
  side: Side
  id: string
  name: string
  /** 'built': it is there already; 'tent': a tent has no rooms. */
  may: 'ok' | 'built' | 'tent'
  cost: Cost
}

export interface Works {
  /** The next house, and ordering it on credit as at the mailbox. */
  next(): { name: string; cost: number } | null
  order(): ReturnType<typeof mayOrder>
  /** A basement that could be dug under the house, and digging it on credit. */
  cellar(): { w: number; d: number; cost: number } | null
  dig(): ReturnType<typeof mayOrder>
  /** The rooms the house has, and the wings each could get. */
  rooms(): RoomInfo[]
  /** Build a wing on a side of a room: paid at once in whistles and things, there at once. */
  extend(room: string, side: Side): 'ok' | 'poor' | 'short' | 'most' | 'tight' | 'tent' | 'none'
  /** The rooms that can stand on the sides of the hall, behind doors. */
  sideRooms(): SideRoomInfo[]
  /** Build one: paid at once in whistles and things, there at once. */
  addRoom(side: Side): 'ok' | 'poor' | 'short' | 'built' | 'tent'
}

interface Deps {
  state: { readonly value: HouseState }
  set(patch: Partial<HouseState>): void
  cfg: HouseConfig
  levelDef(n?: number): LevelDef | undefined
  rooms(): Array<{ id: string; plan: RoomPlan; area: { w: number; d: number } }>
  built(room: string): boolean
  /** Rooms change size inside `change`: what hangs on their walls goes along, and the room one stands in is rebuilt. */
  grown(change: () => void): void
}

registerStrings('ru', {
  'house.ready': 'Дом станет больше',
  'house.dug': 'Подвал готов',
  'house.ready.note': 'Строители обещают закончить к утру.',
})
registerStrings('en', {
  'house.ready': 'The house grows',
  'house.dug': 'The basement is ready',
  'house.ready.note': 'The builders promise to finish by the morning.',
})

export function setupWorks(api: PluginApi, d: Deps): void {
  const { cfg, state } = d
  api.findRegistry('calendar:events')?.register({
    id: 'house:works',
    order: 30,
    events: () => {
      const { readyDay: day, digging } = state.value
      return [
        { id: 'house:ready', name: t(digging ? 'house.dug' : 'house.ready'), note: t('house.ready.note'), icon: 'house', color: '#b07a1e', from: day, to: day },
      ]
    },
  })
  const tent = () => state.value.level < cfg.worksFromLevel
  const roomCost: Cost = { bells: cfg.roomBells, items: cfg.roomItems }
  const rule = { cells: cfg.wingCells, most: cfg.wingMost }
  const costOf = (room: string): Cost =>
    wingCost({ bells: cfg.wingBells, items: cfg.wingItems }, room === BASEMENT ? cfg.wingBasement : room === ATTIC ? cfg.wingAttic : 1)
  const wingsOf = (room: string) => state.value.wings[room] ?? noWings()
  const cellar = () => (state.value.basement ? null : (d.levelDef()?.basement ?? null))
  const onCredit = (work: { cost: number } | null | undefined, patch: Partial<HouseState>) => {
    const may = mayOrder(state.value.debt, state.value.readyDay, !!work)
    if (may === 'ok') d.set({ debt: work!.cost, readyDay: api.time.dayIndex + 1, ...patch })
    return may
  }
  const rooms: Works['rooms'] = () =>
    d.rooms().map(({ id, plan, area }) => ({
      id,
      name: t(ROOM_NAMES[id as Room] ?? id),
      w: plan.w,
      d: plan.d,
      cost: costOf(id),
      sides: SIDES.map((side) => ({ side, may: tent() ? ('tent' as const) : mayExtend(plan, wingsOf(id), side, rule, area.w, area.d) })),
    }))
  /** Take a price from the player: all of it or nothing. */
  const pay = (cost: Cost): 'ok' | 'poor' | 'short' => {
    const actor = api.entities.player()
    const wallet = api.services.find('economy:wallet')
    const inventory = api.services.get('items:inventory')
    if (!actor) return 'poor'
    const can = payable(cost, wallet?.bells.value ?? 0, (item) => inventory.count(actor, item))
    if (can !== 'ok') return can
    if (cost.bells > 0) wallet?.spend(cost.bells)
    for (const it of cost.items) inventory.remove(actor, it.item, it.count)
    api.audio.play('economy:coins')
    return 'ok'
  }
  const extend: Works['extend'] = (room, side) => {
    const may = rooms()
      .find((r) => r.id === room)
      ?.sides.find((s) => s.side === side)?.may
    if (!may) return 'none'
    if (may !== 'ok') return may
    const paid = pay(costOf(room))
    if (paid !== 'ok') return paid
    const wings = { ...wingsOf(room), [side]: wingsOf(room)[side] + cfg.wingCells }
    d.grown(() => d.set({ wings: { ...state.value.wings, [room]: wings } }))
    return 'ok'
  }
  const sideRooms: Works['sideRooms'] = () =>
    SIDES.map((side) => {
      const id = SIDE_ROOM[side]
      return { side, id, name: t(ROOM_NAMES[id]), may: tent() ? 'tent' : d.built(id) ? 'built' : 'ok', cost: roomCost }
    })
  const addRoom: Works['addRoom'] = (side) => {
    const room = sideRooms().find((r) => r.side === side)!
    if (room.may !== 'ok') return room.may
    const paid = pay(roomCost)
    if (paid !== 'ok') return paid
    d.grown(() => d.set({ rooms: { ...state.value.rooms, [room.id]: { wall: cfg.wall, floor: cfg.floor } } }))
    return 'ok'
  }
  api.services.provide('house:works', {
    next: () => d.levelDef(state.value.level + 1) ?? null,
    order: () => onCredit(d.levelDef(state.value.level + 1), {}),
    cellar,
    dig: () => onCredit(cellar(), { digging: true }),
    rooms,
    extend,
    sideRooms,
    addRoom,
  })
}
