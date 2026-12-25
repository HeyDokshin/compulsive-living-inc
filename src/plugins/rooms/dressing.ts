/**
 * What dresses a room: shelves and what is on them, crates, beams, lanterns. Only looks — nothing here is in the way or
 * to be used; what stands on the floor needs the room's own blocks. Data of any pack (`rooms.dressing.json5`), by sets: a
 * room asks for a set and a level of it (`dressing` of its shell). A thing on a wall goes out of sight with it when the
 * wall is cut low towards the camera. `drawDressing.ts` draws it.
 */
import { z, type RegistryEntry } from '@sdk'
import type { Side } from './shell'

/** On a wall: along it, height, out from it; else x, height, z. Then degrees round, size. */
export type DressingSpot = [number, number, number, number?, number?]

export interface DressingDef extends RegistryEntry {
  /** Whose it is: the rooms that ask for this set. */
  set: string
  model: string
  wall?: Side
  palette?: Record<string, string>
  /** The level (of the shop, the office…) from which it is there. */
  level: number
  /** Stands by its wall, not on it: stays when the wall is cut low. */
  stays: boolean
  /** Gives light (the kit's `lanterns`, or the room's own). */
  lamp: boolean
  /** Lies flat on the floor: walked over. */
  flat: boolean
  at: DressingSpot[]
}

export const DressingSchema = z.object({
  id: z.string(),
  set: z.string(),
  model: z.string(),
  wall: z.enum(['north', 'south', 'west', 'east']).optional(),
  palette: z.record(z.string(), z.string()).optional(),
  level: z.number().int().min(1).max(5).default(1),
  stays: z.boolean().default(false),
  lamp: z.boolean().default(false),
  flat: z.boolean().default(false),
  at: z.array(z.tuple([z.number(), z.number(), z.number(), z.number().optional(), z.number().optional()])).min(1),
})

/** What of a set (or several) there is at a level: everything up to it. */
export const dressingAt = <T extends { set: string; level: number }>(defs: readonly T[], set: string | readonly string[], level: number): T[] =>
  defs.filter((d) => (typeof set === 'string' ? d.set === set : set.includes(d.set)) && d.level <= level)

export interface Place {
  x: number
  y: number
  z: number
  rotY: number
  scale: number
}

export interface RoomSize {
  /** Cells, the walls' ring included. */
  w: number
  d: number
}

/** Turned to the room: the way a wall's things face. */
const FACING: Record<Side, number> = { north: 0, south: Math.PI, west: Math.PI / 2, east: -Math.PI / 2 }

/** Where a thing stands in a room of this size, from the corner of its ring and its floor. */
export function dressingPlace(room: RoomSize, wall: Side | undefined, [a, y, b, deg = 0, scale = 1]: DressingSpot): Place {
  const turn = (deg * Math.PI) / 180
  if (!wall) return { x: a, y, z: b, rotY: turn, scale }
  const rotY = FACING[wall] + turn
  if (wall === 'north') return { x: a, y, z: 1 + b, rotY, scale }
  if (wall === 'south') return { x: a, y, z: room.d - 1 - b, rotY, scale }
  return { x: wall === 'west' ? 1 + b : room.w - 1 - b, y, z: a, rotY, scale }
}
