/**
 * What dresses the shop's room: counters and what is under them, crates, shelves on the walls, the till, lights.
 * Only looks — nothing here is for sale or in the way. Data in content/shop/shop.dressing.json5; a thing
 * on a wall goes out of sight with it when the wall is cut low towards the camera.
 */
import { z, type RegistryEntry } from '@sdk'
import { SHOP_D, SHOP_W } from './layout'

export type WallSide = 'north' | 'south' | 'west' | 'east'

/** On a wall: along it, height, out from it; else x, height, z. Then degrees round, size. */
export type DressingSpot = [number, number, number, number?, number?]

export interface DressingDef extends RegistryEntry {
  model: string
  wall?: WallSide
  palette?: Record<string, string>
  /** The shop's level from which it is there. */
  level: number
  /** Stands by its wall, not on it: stays when the wall is cut low. */
  stays: boolean
  /** Gives light (see the plugin's `lamps`). */
  lamp: boolean
  /** Lies flat on the floor: walked over. */
  flat: boolean
  at: DressingSpot[]
}

export const DressingSchema = z.object({
  id: z.string(),
  model: z.string(),
  wall: z.enum(['north', 'south', 'west', 'east']).optional(),
  palette: z.record(z.string(), z.string()).optional(),
  level: z.number().int().min(1).max(5).default(1),
  stays: z.boolean().default(false),
  lamp: z.boolean().default(false),
  flat: z.boolean().default(false),
  at: z.array(z.tuple([z.number(), z.number(), z.number(), z.number().optional(), z.number().optional()])).min(1),
})

/** What dresses the room at a level: everything up to it. */
export const dressingAt = <T extends { level: number }>(defs: readonly T[], level: number): T[] => defs.filter((d) => d.level <= level)

export interface Place {
  x: number
  y: number
  z: number
  rotY: number
  scale: number
}

/** Turned to the room: the way a wall's things face. */
const FACING: Record<WallSide, number> = { north: 0, south: Math.PI, west: Math.PI / 2, east: -Math.PI / 2 }

/** Where a thing stands, from the room's corner and its floor. */
export function dressingPlace(wall: WallSide | undefined, [a, y, b, deg = 0, scale = 1]: DressingSpot): Place {
  const turn = (deg * Math.PI) / 180
  if (!wall) return { x: a, y, z: b, rotY: turn, scale }
  const rotY = FACING[wall] + turn
  if (wall === 'north') return { x: a, y, z: 1 + b, rotY, scale }
  if (wall === 'south') return { x: a, y, z: SHOP_D - 1 - b, rotY, scale }
  return { x: wall === 'west' ? 1 + b : SHOP_W - 1 - b, y, z: a, rotY, scale }
}

/** Is this wall between the room and the camera (the rooms kit draws it low then)? Yaw in degrees. */
export function wallIsCut(wall: WallSide, yawDeg: number): boolean {
  const yaw = (yawDeg * Math.PI) / 180
  const x = wall === 'west' ? -1 : wall === 'east' ? 1 : 0
  const z = wall === 'north' ? -1 : wall === 'south' ? 1 : 0
  return x * Math.sin(yaw) + z * Math.cos(yaw) > 0.01
}
