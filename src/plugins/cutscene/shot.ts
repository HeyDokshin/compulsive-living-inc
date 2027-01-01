/** Where a conversation is filmed from (pure: tested without three.js). */

export interface ShotSettings {
  zoom: number
  fit: number
  pitch: number
  /** How high above the feet the camera looks (blocks): under the faces, so that they stand over the words. */
  focus: number
  /** The screen shape (width / height) the two-shot is composed for: a narrower one sees wider. */
  aspect: number
  /** On a narrower one the faces go up, off the words and answers under them: by this share of half of what else is seen there. */
  raise: number
  /** …and by this share of half the picture on a low screen (a phone on its side), where the words take more of it. */
  raiseLow: number
  /** One stands (or sits) higher than the other: how much wider it is taken for a block of that. */
  steep: number
  /** What stands nearer to the camera than this in front of the nearer of the two (blocks) is cut away. */
  clipMargin: number
}

/** The lens: how many blocks are half the picture's height at zoom 1, and the tangent of half its angle. */
export interface Lens {
  half: number
  spread: number
}

export interface ShotInput {
  /** The player's feet. */
  px: number
  py: number
  pz: number
  /** Whom they talk to. */
  nx: number
  ny: number
  nz: number
  /** Camera yaw now (degrees): of the two side views, the nearer one is taken… */
  viewYaw: number
  /** …or the other one (when the nearer one is blocked by a wall or a tree)… */
  flip: boolean
  /** …and the camera goes so far round them from there (degrees). */
  turn: number
  /** The screen's width / height now (a phone held upright is below 1). */
  aspect: number
  /** What is left of it for the two over the words and the answers: from where to where (shares of its height, from the top). */
  free?: { from: number; to: number }
  /** It is a low screen. */
  low: boolean
  /** The camera stands so much higher than usual (degrees). */
  above?: number
  /** …and so much more to look over what stands before them on a counter (degrees): the one nearer to it then stays as high in the picture. */
  rise?: number
  lens: Lens
  cfg: ShotSettings
}

export interface Shot {
  x: number
  y: number
  z: number
  yaw: number
  pitch: number
  zoom: number
  /** Where the cut-away starts, in front of the focus (blocks). */
  clip: number
}

const out: Shot = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, zoom: 1, clip: 1 }
const DEG = 180 / Math.PI
/** The ground before the feet is a little uneven: the cut keeps so far off it (blocks). */
const GROUND = 0.35
/** One higher than the other, the camera goes up by this share of it: it stays with the lower face, which the words are nearest to. */
const RISE = 0.1
/** From above a face is so much lower in the picture, as if it were so far before the middle (blocks). */
const FACE = 0.12
/** a − b in degrees, in (−180, 180]. */
export const angleDiff = (a: number, b: number) => ((((a - b) % 360) + 540) % 360) - 180

/**
 * A two-shot from the side: both are in the picture, the camera looks at the point midway between them
 * and doesn't care who speaks. Yaw follows the camera convention: the camera
 * sits at (sin yaw, cos yaw) from what it looks at. Returns a shared object (no garbage).
 */
export function shotFor(i: ShotInput): Shot {
  const c = i.cfg
  const dx = i.nx - i.px
  const dz = i.nz - i.pz
  const dist = Math.hypot(dx, dz)
  // the side views: camera perpendicular to the line between them
  const side = Math.atan2(-dz, dx) * DEG
  const near = Math.abs(angleDiff(side, i.viewYaw)) <= 90
  out.yaw = ((((near !== i.flip ? side : side + 180) + i.turn) % 360) + 360) % 360
  out.x = i.px + dx / 2
  out.z = i.pz + dz / 2
  const down = Math.min(i.py, i.ny)
  const rise = Math.abs(i.py - i.ny)
  out.y = down + rise * RISE + c.focus
  out.pitch = c.pitch + (i.above ?? 0) + (i.rise ?? 0)
  // the frame's height is what zoom sets: a screen narrower than the shot is composed for takes it wider
  const narrow = Math.min(1, i.aspect / Math.max(0.1, c.aspect))
  out.zoom = (c.zoom * Math.min(1, c.fit / Math.max(0.1, dist)) * narrow) / (1 + rise * c.steep)
  // upright, the faces stand no lower than the middle of what the words leave free
  const room = narrow < 1 && i.free ? 1 - i.free.from - i.free.to : 0
  out.y -= (i.lens.half / out.zoom) * (Math.max((1 - narrow) * c.raise, room) + (i.low ? c.raiseLow : 0))
  // the cut-away: in front of both of them, and no nearer than where the picture's lower edge still meets the ground
  // before the feet (nearer, it would slice the ground, a floor or the water open)
  const yaw = out.yaw / DEG
  const cx = Math.sin(yaw)
  const cz = Math.cos(yaw)
  const toward = Math.max((i.px - out.x) * cx + (i.pz - out.z) * cz, (i.nx - out.x) * cx + (i.nz - out.z) * cz)
  if (i.rise) out.y -= (toward + FACE) * Math.tan(out.pitch / DEG) - FACE * Math.tan((out.pitch - i.rise) / DEG)
  const half = (i.lens.half / out.zoom) * Math.cos(out.pitch / DEG)
  const ground = (half - (out.y - down)) / (Math.sin(out.pitch / DEG) + i.lens.spread * Math.cos(out.pitch / DEG))
  out.clip = Math.max(ground + GROUND, toward + c.clipMargin)
  return out
}

/** Near enough to where one should stand (blocks). */
const STAND_SLACK = 0.03

/**
 * How far to step (blocks; negative = back) to stand `want` from someone `dist` away, at most `speed · dt`:
 * the player steps up to whom they talk to, and back when they stand right on top of them.
 */
export function standOff(dist: number, want: number, speed: number, dt: number): number {
  if (dist > 6 || Math.abs(dist - want) <= STAND_SLACK) return 0
  const d = dist - want
  return Math.sign(d) * Math.min(Math.abs(d), speed * dt)
}

/**
 * Someone facing `rotY` (radians) turned towards a camera looking from `yaw` (radians) until it sees them at three
 * quarters: `facing` away from it; nobody is turned by more than `most`, nor further to it than that.
 */
export function cheatTo(rotY: number, yaw: number, facing: number, most: number): number {
  const d = Math.atan2(Math.sin(yaw - rotY), Math.cos(yaw - rotY))
  const more = Math.min(most, Math.max(0, Math.abs(d) - facing))
  return rotY + Math.sign(d) * more
}
