/** Doors between the rooms of the house: where they are in a wall and where one steps in through them (pure, tested). */
import type { Cell, RoomPlan } from './room'
import type { Side } from './wings'

/** A wall of a room: a side a room can be built on, or the front. */
export type Wall = Side | 'front'

/** The door's cell in a wall: near the wall's far end (front for the sides, right for the back and front), clear of stairs and corners. */
export function doorOn(p: RoomPlan, wall: Wall): Cell {
  if (wall === 'left') return { x: p.x0, z: p.z0 + p.d - 2 }
  if (wall === 'right') return { x: p.x0 + p.w - 1, z: p.z0 + p.d - 2 }
  return { x: p.x0 + p.w - 2, z: wall === 'back' ? p.z0 : p.z0 + p.d - 1 }
}

const INTO: Record<Wall, Cell> = { left: { x: 1, z: 0 }, right: { x: -1, z: 0 }, back: { x: 0, z: 1 }, front: { x: 0, z: -1 } }

/** The floor cell just inside a wall's door. */
export function stepIn(p: RoomPlan, wall: Wall): Cell {
  const d = doorOn(p, wall)
  return { x: d.x + INTO[wall].x, z: d.z + INTO[wall].z }
}

/** The way one faces having come in through a wall's door (rotY). */
export const facingIn = (wall: Wall): number => Math.atan2(INTO[wall].x, INTO[wall].z)

/** The wall a room on a side of the hall is entered through: the one facing the hall. */
export const opposite = (side: Side): Wall => (side === 'left' ? 'right' : side === 'right' ? 'left' : 'front')
