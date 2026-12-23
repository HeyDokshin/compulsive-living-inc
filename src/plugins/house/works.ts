/** What the island office orders for the house: the next house, the basement, and wings on the sides of its rooms. */
import { payable, type Cost } from '@shared/cost'
import { t, type PluginApi } from '@sdk'
import type { HouseConfig, HouseState, LevelDef } from './index'
import { ATTIC, BASEMENT } from './ids'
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
  sides: Array<{ side: Side; may: ReturnType<typeof mayExtend> }>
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
  extend(room: string, side: Side): 'ok' | 'poor' | 'short' | 'most' | 'tight' | 'none'
}

interface Deps {
  state: { readonly value: HouseState }
  set(patch: Partial<HouseState>): void
  cfg: HouseConfig
  levelDef(n?: number): LevelDef | undefined
  rooms(): Array<{ id: string; plan: RoomPlan; area: { w: number; d: number } }>
  /** Rooms change size inside `change`: what hangs on their walls goes along, and the room one stands in is rebuilt. */
  grown(change: () => void): void
}

export function setupWorks(api: PluginApi, d: Deps): void {
  const { cfg, state } = d
  const names: Record<string, string> = { [ATTIC]: 'Мансарда', [BASEMENT]: 'Подвал' }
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
      name: t(names[id] ?? 'Зал'),
      w: plan.w,
      d: plan.d,
      cost: costOf(id),
      sides: SIDES.map((side) => ({ side, may: mayExtend(plan, wingsOf(id), side, rule, area.w, area.d) })),
    }))
  const extend: Works['extend'] = (room, side) => {
    const actor = api.entities.player()
    const may = rooms()
      .find((r) => r.id === room)
      ?.sides.find((s) => s.side === side)?.may
    if (!may || !actor) return 'none'
    if (may !== 'ok') return may
    const cost = costOf(room)
    const wallet = api.services.find('economy:wallet')
    const inventory = api.services.get('items:inventory')
    const can = payable(cost, wallet?.bells.value ?? 0, (item) => inventory.count(actor, item))
    if (can !== 'ok') return can
    if (cost.bells > 0) wallet?.spend(cost.bells)
    for (const it of cost.items) inventory.remove(actor, it.item, it.count)
    const wings = { ...wingsOf(room), [side]: wingsOf(room)[side] + cfg.wingCells }
    d.grown(() => d.set({ wings: { ...state.value.wings, [room]: wings } }))
    api.audio.play('economy:coins')
    return 'ok'
  }
  api.services.provide('house:works', {
    next: () => d.levelDef(state.value.level + 1) ?? null,
    order: () => onCredit(d.levelDef(state.value.level + 1), {}),
    cellar,
    dig: () => onCredit(cellar(), { digging: true }),
    rooms,
    extend,
  })
}
