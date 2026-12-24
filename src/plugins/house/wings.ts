/** Wings: cells added to a room on a side the player chose (pure, tested). The front wall keeps the door. */
import type { Cost } from '@shared/cost'
import type { RoomPlan } from './room'

export const SIDES = ['left', 'right', 'back'] as const
export type Side = (typeof SIDES)[number]
/** Cells added on each side. */
export type Wings = Record<Side, number>

export const noWings = (): Wings => ({ left: 0, right: 0, back: 0 })

/** The room with its wings: wider to the left and right, deeper to the back; the door stays where it was. */
export function extendRoom(p: RoomPlan, wings: Wings): RoomPlan {
  if (!wings.left && !wings.right && !wings.back) return p
  const x0 = p.x0 - wings.left
  const z0 = p.z0 - wings.back
  const w = p.w + wings.left + wings.right
  const d = p.d + wings.back
  const inside = (x: number, z: number) => x >= x0 && x < x0 + w && z >= z0 && z < z0 + d
  return {
    x0,
    z0,
    w,
    d,
    door: p.door,
    spawn: p.spawn,
    kindAt(x, z) {
      if (!inside(x, z)) return 'outside'
      if (x === p.door.x && z === p.door.z) return 'door'
      return x === x0 || z === z0 || x === x0 + w - 1 || z === z0 + d - 1 ? 'wall' : 'floor'
    },
    outward(x, z) {
      return { x: x === x0 ? -1 : x === x0 + w - 1 ? 1 : 0, z: z === z0 ? -1 : z === z0 + d - 1 ? 1 : 0 }
    },
  }
}

/** How wings are built: so many cells at a time, so many at most on a side. */
export interface WingRule {
  cells: number
  most: number
}

/** May one more wing go on this side of a room (as it is now, wings included)? 'most' — the side has all it may, 'tight' — no room in the area. */
export function mayExtend(p: RoomPlan, wings: Wings, side: Side, rule: WingRule, areaW: number, areaD: number): 'ok' | 'most' | 'tight' {
  if (wings[side] + rule.cells > rule.most) return 'most'
  const fits = side === 'left' ? p.x0 - rule.cells >= 0 : side === 'right' ? p.x0 + p.w + rule.cells <= areaW : p.z0 - rule.cells >= 0
  return fits && areaD >= p.d ? 'ok' : 'tight'
}

/** What a wing costs on a floor: the price times the floor's factor (less underground, more upstairs). */
export function wingCost(base: Cost, factor: number): Cost {
  return { bells: Math.round(base.bells * factor), items: base.items.map((it) => ({ item: it.item, count: Math.max(1, Math.round(it.count * factor)) })) }
}
