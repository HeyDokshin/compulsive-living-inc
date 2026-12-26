import type { Camera, Vector3 } from 'three'
import type { CameraShot, IsoCamera } from '../../render/IsoCamera'
import type { RoomBounds } from '../../render/roomFrame'
import type { ViewMode } from '../../render/viewModes'
import type { Dispose } from '../../util/disposables'

/**
 * The camera as a plugin sees it: where it looks, and shots of the plugin's own. The rest of the engine's camera
 * (its smoothing, the title screen's zoom, the walls it steps round) is not a plugin's to set.
 */
export interface CameraView {
  /** What the camera follows and looks at (read it; `jumpTo` moves it). */
  readonly target: Readonly<Vector3>
  /** What is in the middle of the picture right now, a shot blended in. */
  readonly viewTarget: Readonly<Vector3>
  /** The three.js camera, to project a point onto the screen or read where the camera stands. Do not move it. */
  readonly camera: Camera
  /** Frustum half-extents at the focus plane (blocks). */
  readonly halfWidth: number
  readonly halfHeight: number
  /** Which of the 4 views (0..3), and the yaw it turns towards (degrees). */
  readonly quarter: number
  readonly targetYaw: number
  /** Yaw, pitch (degrees) and zoom shown right now, a shot blended in. */
  readonly viewYaw: number
  readonly viewPitch: number
  readonly shownZoom: number
  /** The player's zoom as shown (eases towards the one set), without any shot. */
  readonly currentZoom: number
  /** How far some shot is blended in (0…1): 0 is the usual view. */
  readonly shotWeight: number
  /** Tilted up from the usual pitch by this many degrees (to see the sky); set it back when done. */
  tilt: number
  tiltBy(degrees: number): void
  /** The view: from above, level with the horizon, or from the eyes. Setting it moves nobody. */
  view: ViewMode
  /** How far the view from the eyes is blended in (0…1). */
  readonly eyeShown: number
  /** Turn by quarter turns. */
  rotate(steps: number): void
  /** Turn to this one of the 4 views, the short way, wherever the player has turned the camera by hand. */
  face(quarter: number): void
  /** Horizontal direction the camera looks along (unit XZ). */
  forwardXZ(): { x: number; z: number }
  /** Screen-relative movement → world XZ ("up = away from the camera"). */
  screenToWorldDir(right: number, up: number, out?: Vector3): Vector3
  /** Look here at once, with no glide (the player was put somewhere else). */
  jumpTo(x: number, y: number, z: number): void
  /**
   * Take a shot (a close-up, a photo, a ride): it starts as the view is now and blends in over `seconds`. Move it
   * by writing its `target`, `yaw`, `pitch`, `zoom`, any frame; `end(seconds)` gives the view back. Shots stack:
   * the newest is shown, and ending it shows the one before. A plugin's shots end with it.
   */
  shot(seconds?: number, opts?: { clip?: number }): CameraShot
  /**
   * Keep a room in the picture while the player is in it (blocks, world: the walls' outer faces, `y0` the floor, `y1`
   * the walls' tops): one that fits stands still and fills it, a bigger one is followed no further than its walls. The
   * rooms kit does this for every room it draws. Returns how to stop; stops with the plugin.
   */
  room(bounds: RoomBounds): () => void
}

export function createCameraView(iso: IsoCamera, track: (fn: Dispose) => Dispose, keepIn: (room: RoomBounds) => () => void): CameraView {
  return {
    get target() {
      return iso.target
    },
    get viewTarget() {
      return iso.viewTarget
    },
    get camera() {
      return iso.camera
    },
    get halfWidth() {
      return iso.halfWidth
    },
    get halfHeight() {
      return iso.halfHeight
    },
    get quarter() {
      return iso.quarter
    },
    get targetYaw() {
      return iso.targetYaw
    },
    get viewYaw() {
      return iso.viewYaw
    },
    get viewPitch() {
      return iso.viewPitch
    },
    get shownZoom() {
      return iso.shownZoom
    },
    get currentZoom() {
      return iso.currentZoom
    },
    get shotWeight() {
      return iso.shotWeight
    },
    get tilt() {
      return iso.tilt
    },
    set tilt(degrees) {
      iso.tilt = degrees
    },
    tiltBy: (degrees) => iso.tiltBy(degrees),
    get view() {
      return iso.view
    },
    set view(mode) {
      iso.setView(mode)
    },
    get eyeShown() {
      return iso.eyeShown
    },
    rotate: (steps) => iso.rotate(steps),
    face: (quarter) => iso.face(quarter),
    forwardXZ: () => iso.forwardXZ(),
    screenToWorldDir: (right, up, out) => iso.screenToWorldDir(right, up, out),
    jumpTo: (x, y, z) => void iso.target.set(x, y, z),
    shot: (seconds, opts) => {
      const shot = iso.take(seconds, opts?.clip)
      const end = shot.end
      const over = track(() => end(0.01))
      shot.end = (seconds) => {
        end(seconds)
        over() // (ended already: nothing is left to undo when the plugin unloads)
      }
      return shot
    },
    room: (bounds) => track(keepIn(bounds)),
  }
}
