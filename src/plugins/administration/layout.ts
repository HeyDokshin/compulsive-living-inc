/**
 * The office's floor plan, apart from the world and three.js: walls all round, the desk before the far one, the door
 * opposite. Cells are world cells; the room's corner is (x0, z0). What only looks is data
 * (content/administration/rooms.dressing.json5): what stands on the floor there has its cells here.
 */
export interface Cell {
  x: number
  z: number
}

/** A point of the room, and which way what is there looks (radians). */
export interface Spot {
  x: number
  z: number
  rotY: number
}

export const HALL_W = 14
export const HALL_D = 10

/** What stands on the floor, from the office's level on: [x, z] from the room's corner. */
const STANDS: ReadonlyArray<{ level: number; cells: ReadonlyArray<readonly [number, number]> }> = [
  // archives, shelves, a fern, the island in small, the bench, the globe, plants, the coat rack
  { level: 1, cells: [[1, 1], [2, 1], [11, 1], [12, 1], [9, 1], [1, 5], [2, 5], [1, 6], [2, 6], [12, 5], [12, 6], [12, 7], [12, 3], [1, 8], [12, 8], [4, 8]] }, // prettier-ignore
  // a third archive and the flag
  {
    level: 2,
    cells: [
      [1, 2],
      [4, 1],
    ],
  },
  // parcels waiting to be sent
  { level: 3, cells: [[10, 1]] },
  // another plant, a lamp to read by
  {
    level: 4,
    cells: [
      [9, 8],
      [12, 4],
    ],
  },
]
/** Tops one could put a cup on: x0, z0, x1, z1, height. */
export const HALL_TOPS: ReadonlyArray<readonly [number, number, number, number, number]> = [[5, 2, 9, 3, 0.85]]

export interface HallPlan {
  x0: number
  z0: number
  doors: Cell[]
  windows: Cell[]
  desk: Cell[]
  /** Everything one cannot walk onto, the desk and the armchair's place with it. */
  solid: Set<string>
  /** The shelves of the catalogue, and the island in small. */
  shelves: Cell[]
  table: Cell[]
  /** Where Капа sits, and the middle of the table with the island. */
  seat: Spot
  model: Spot
  /** Just inside the door, facing the room. */
  entry: Spot
}

export const cellKey = (x: number, z: number) => `${x},${z}`

export function planHall(x0: number, z0: number, level: number): HallPlan {
  const at = (x: number, z: number): Cell => ({ x: x0 + x, z: z0 + z })
  const desk = [5, 6, 7, 8].map((x) => at(x, 2))
  const stands = STANDS.filter((s) => s.level <= level).flatMap((s) => s.cells.map(([x, z]) => at(x, z)))
  return {
    x0,
    z0,
    doors: [at(6, HALL_D - 1), at(7, HALL_D - 1)],
    windows: [at(3, 0), at(10, 0), at(0, 4), at(HALL_W - 1, 3)],
    desk,
    solid: new Set([...desk, at(6, 1), at(7, 1), ...stands].map((c) => cellKey(c.x, c.z))),
    shelves: [11, 12].map((x) => at(x, 1)),
    table: [at(1, 5), at(2, 5), at(1, 6), at(2, 6)],
    seat: { x: x0 + 7, z: z0 + 1.74, rotY: 0 },
    model: { x: x0 + 2, z: z0 + 6, rotY: 0 },
    entry: { x: x0 + 7, z: z0 + HALL_D - 1.5, rotY: Math.PI },
  }
}

export const isOneOf = (cells: readonly Cell[], x: number, z: number): boolean => {
  for (const c of cells) if (c.x === x && c.z === z) return true
  return false
}

/** Where a shot is taken from (`cutscene:talk`, degrees and blocks). */
export interface DeskShot {
  x: number
  y: number
  z: number
  yaw: number
  pitch: number
  zoom: number
  clip: number
}

export interface DeskShotSettings {
  /** Round from straight before the desk, at most (less, the farther aside the player stands), and up (degrees). */
  yaw: number
  pitch: number
  zoom: number
  /** How far across from one another the two are in the picture (blocks). */
  apart: number
  /** What it looks at over the floor: about the faces (blocks). */
  height: number
  /** How far across, and up, the two are moved to leave room for the window: beside it, or over it on a narrow screen (blocks at `zoom` 1). */
  aside: number
  above: number
  /** The screen (width / height) `aside` is set for: on a wider one they go farther. */
  aspect: number
  /** Narrower than this (width / height) the window lies at the picture's foot. */
  wide: number
}

/** Капа's face to the camera, the player before the desk, the window beside them. */
export function deskShot(
  out: DeskShot,
  seat: { x: number; z: number },
  player: { x: number; z: number },
  floor: number,
  aspect: number,
  c: DeskShotSettings,
): void {
  // (on the side the player stands to: they do not stand before her)
  const side = player.x > seat.x + 0.5 ? -1 : 1
  const off = Math.abs(player.x - seat.x)
  const before = player.z - seat.z
  // (as far round as sets them `apart`; someone far aside already is)
  const round = Math.asin(Math.min(1, c.apart / Math.max(1e-3, Math.hypot(off, before)))) - Math.atan2(off, before)
  const turn = Math.max(0, Math.min((c.yaw * Math.PI) / 180, round))
  const yaw = side * turn
  const beside = aspect >= c.wide
  const near = Math.min(1, c.apart / (off * Math.cos(turn) + before * Math.sin(turn)))
  const zoom = c.zoom * near * (beside ? 1 : Math.min(1, aspect + 0.25))
  const right = beside ? (c.aside * Math.max(1, aspect / c.aspect)) / zoom : 0
  out.x = (seat.x + player.x) / 2 + Math.cos(yaw) * right
  out.z = (seat.z + player.z) / 2 - Math.sin(yaw) * right
  out.y = floor + c.height - (beside ? 0 : c.above / zoom)
  out.yaw = ((yaw * 180) / Math.PI + 360) % 360
  out.pitch = c.pitch
  out.zoom = zoom
  out.clip = CUT
}
/** Nothing of the room is cut away before the two but what stands behind the camera (blocks). */
const CUT = 8
