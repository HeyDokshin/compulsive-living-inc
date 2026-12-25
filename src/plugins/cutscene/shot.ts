/** Where a conversation is filmed from (pure: tested without three.js). */

export interface ShotSettings {
  zoom: number
  fit: number
  pitch: number
  eyeHeight: number
  /** The screen shape (width / height) the two-shot is composed for: a narrower one sees wider. */
  aspect: number
  /** Things nearer the camera than this (blocks in front of the focus) are cut away… */
  clip: number
  /** …but never the two: the cut stays this far in front of the nearer one (blocks). */
  clipMargin: number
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
  /** …or the other one (when the nearer one is blocked by a wall or a tree). */
  flip: boolean
  /** The screen's width / height now (a phone held upright is below 1). */
  aspect: number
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
/** a − b in degrees, in (−180, 180]. */
export const angleDiff = (a: number, b: number) => ((((a - b) % 360) + 540) % 360) - 180

/**
 * A two-shot from the side: both stand whole in the picture, the camera looks at the point midway
 * between their faces and doesn't care who speaks. Yaw follows the camera convention: the camera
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
  out.yaw = (((near !== i.flip ? side : side + 180) % 360) + 360) % 360
  out.x = i.px + dx / 2
  out.z = i.pz + dz / 2
  out.y = (i.py + i.ny) / 2 + c.eyeHeight
  out.pitch = c.pitch
  // the frame's height is what zoom sets: a screen narrower than the shot is composed for takes it wider
  out.zoom = c.zoom * Math.min(1, c.fit / Math.max(0.1, dist)) * Math.min(1, i.aspect / Math.max(0.1, c.aspect))
  // the cut-away: far enough in front of the focus to leave both of them whole)
  const yaw = out.yaw / DEG
  const cx = Math.sin(yaw)
  const cz = Math.cos(yaw)
  const toward = Math.max((i.px - out.x) * cx + (i.pz - out.z) * cz, (i.nx - out.x) * cx + (i.nz - out.z) * cz)
  // Portrait screens show much more foreground below the speakers: keep the near clip further back so water/ground never slice in half
  const portraitClip = i.aspect < 1 ? c.clip / Math.max(0.45, i.aspect) : c.clip
  // The two far apart: the picture is `wide` times as high and reaches that much nearer ground. Scaling the cut alone
  // isn't enough: the eyes stay as high over the ground as they were, so the rest comes from the camera's tilt.
  const wide = Math.max(1, dist / c.fit)
  const foreground = portraitClip * wide + ((wide - 1) * c.eyeHeight) / Math.sin(Math.max(1, c.pitch) / DEG)
  out.clip = Math.max(foreground, toward + c.clipMargin)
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
