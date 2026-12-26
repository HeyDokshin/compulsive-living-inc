/**
 * How a room is kept in the picture (pure, tested): a room that fits stands still in the middle of it, in a bigger one
 * the camera goes along with the player only as far as keeps the room's walls by the picture's edges — and never so
 * far behind that the player leaves the middle of the picture.
 */

/** What is seen of a room (blocks, world): its walls' outer faces, the floor, the walls' tops. */
export interface RoomBounds {
  x0: number
  z0: number
  x1: number
  z1: number
  y0: number
  y1: number
}

export interface FrameView {
  /** Degrees, as the camera has them. */
  viewYaw: number
  viewPitch: number
  /** Half the picture at the focus (blocks). */
  halfWidth: number
  halfHeight: number
}

export interface FrameSettings {
  /** How far a wall may come in from the picture's edge (0: not at all … 1: to the middle). */
  edge: number
  /** The player stays within this share of the way from the middle to the edges. */
  safe: number
  /** How much of the room's nearest corner may stick out under the picture (a share of half of it). */
  crop: number
}

interface Point {
  x: number
  y: number
  z: number
}

/** The floor seen from the side, under the walls (blocks). */
const SLAB = 0.45
const RAD = Math.PI / 180

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Where the camera looks (into `out`, which may be `at` itself) when the middle of the player is at `at`. */
export function frameRoom(room: RoomBounds, view: FrameView, at: Readonly<Point>, c: FrameSettings, out: Point): void {
  const { x, y, z } = at
  const sinYaw = Math.sin(view.viewYaw * RAD)
  const cosYaw = Math.cos(view.viewYaw * RAD)
  const sin = Math.sin(view.viewPitch * RAD)
  const cos = Math.cos(view.viewPitch * RAD)
  // how far from the focus a wall crosses the picture's corner: across it, and deep into it over the floor
  const deep = view.halfHeight / Math.max(0.1, sin)
  const wantX = (view.halfWidth * Math.abs(cosYaw) + deep * Math.abs(sinYaw)) * (1 - c.edge)
  const wantZ = (view.halfWidth * Math.abs(sinYaw) + deep * Math.abs(cosYaw)) * (1 - c.edge)
  const midX = (room.x0 + room.x1) / 2
  const midZ = (room.z0 + room.z1) / 2
  const goX = Math.max(0, (room.x1 - room.x0) / 2 - wantX)
  const goZ = Math.max(0, (room.z1 - room.z0) / 2 - wantZ)
  out.x = clamp(x, midX - goX, midX + goX)
  out.z = clamp(z, midZ - goZ, midZ + goZ)
  // up from the player's middle, to bring the far walls in: no more than leaves the nearest corner at the picture's foot
  const near = Math.abs(sinYaw) * (sinYaw > 0 ? room.x1 - out.x : out.x - room.x0) + Math.abs(cosYaw) * (cosYaw > 0 ? room.z1 - out.z : out.z - room.z0)
  const far = Math.abs(sinYaw) * (sinYaw > 0 ? out.x - room.x0 : room.x1 - out.x) + Math.abs(cosYaw) * (cosYaw > 0 ? out.z - room.z0 : room.z1 - out.z)
  const over = (room.y0 - y) * cos
  const foot = over - near * sin - SLAB * cos
  const top = over + far * sin + (room.y1 - room.y0) * cos
  const lift = Math.max(0, Math.min(foot + view.halfHeight * (1 + c.crop), (foot + top) / 2))
  out.y = y + lift / Math.max(0.1, cos)
  // the player keeps clear of the edges (right and up in the picture, from the focus)
  const dx = x - out.x
  const dz = z - out.z
  const right = dx * cosYaw - dz * sinYaw
  const up = -(dx * sinYaw + dz * cosYaw) * sin - lift
  const sideways = right - clamp(right, -c.safe * view.halfWidth, c.safe * view.halfWidth)
  const ahead = (up - clamp(up, -c.safe * view.halfHeight, c.safe * view.halfHeight)) / Math.max(0.1, sin)
  out.x += sideways * cosYaw - ahead * sinYaw
  out.z += -sideways * sinYaw - ahead * cosYaw
}

/** Half the picture's height (blocks) at which the room fills it: whole across, `share` of its height. */
export function roomHalf(room: RoomBounds, view: { yaw: number; pitch: number; aspect: number }, share: number): number {
  const sinYaw = Math.abs(Math.sin(view.yaw * RAD))
  const cosYaw = Math.abs(Math.cos(view.yaw * RAD))
  const w = room.x1 - room.x0
  const d = room.z1 - room.z0
  const across = w * cosYaw + d * sinYaw
  const cos = Math.cos(view.pitch * RAD)
  const high = (w * sinYaw + d * cosYaw) * Math.sin(view.pitch * RAD) + (room.y1 - room.y0 + SLAB) * cos
  return Math.max(across / view.aspect, high * share) / 2
}
