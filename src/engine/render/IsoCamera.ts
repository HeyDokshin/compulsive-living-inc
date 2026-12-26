import { MathUtils, PerspectiveCamera, Vector3, type Object3D } from 'three'
import { viewTilt, type ViewMode } from './viewModes'
import type { EngineConfig } from '../engineConfig'
import { spring, type Spring } from './spring'

export function shotNear(distance: number, clip: number, weight: number): number {
  return MathUtils.lerp(Math.max(0.4, distance * 0.08), Math.max(0.4, distance - clip), weight)
}

/** Looking up, the ground is checked at this many points between the focus and the camera. */
const CLEAR_STEPS = 6

/** …and what stands on it this often (blocks). */
const ROOF_STEP = 0.7

/** Distance from target for a narrow-FOV perspective camera to frame `halfHeight` blocks above and below the focus. */
export function miniatureDistance(halfHeight: number, fovDeg: number): number {
  const halfFov = MathUtils.degToRad(MathUtils.clamp(fovDeg, 8, 60)) * 0.5
  return halfHeight / Math.max(1e-4, Math.tan(halfFov))
}

/** Everything nearer than this in front of a shot's focus is cut away (blocks), unless the shot says otherwise. */
export const DEFAULT_CLIP = 6

/** A shot taken with `take`: write its fields to move it, `end` it when done. */
export interface CameraShot {
  /** Where it looks. */
  readonly target: Vector3
  zoom: number
  /** Degrees above the horizon. */
  pitch: number
  /** Degrees round the island. */
  yaw: number
  /** Everything nearer than this in front of the focus is cut away (blocks): trees and walls never hide a face. */
  clip: number
  /** In a room too: whoever takes the shot sees to it that the cut stays clear of the floor (`clip` alone cuts only outdoors). */
  indoors: boolean
  /** Whom it is of: a crown standing before anything this near to the focus (blocks, across the picture) opens. 0: none does. */
  clear: number
  /** Give the view back, blending over `seconds`. */
  end(seconds?: number): void
}

/** From the eyes the ground is made out in detail about so far (blocks). */
const EYE_REACH = 9

/**
 * The island's camera: a narrow-FOV telephoto perspective looking down at an angle (the miniature look).
 * Yaw snaps in 90° steps (starting at 45°) and animates smoothly; zoom scales the framing at the focus.
 */

export class IsoCamera {
  readonly camera = new PerspectiveCamera(22, 1, 0.5, 600)
  readonly target = new Vector3(0, 0, 0)
  /** The middle of who is followed, where they are drawn (the focus runs ahead of them); null: nobody is. */
  subject: Vector3 | null = null
  /** Frustum half-extents at the focus plane (world blocks). */
  halfWidth = 1
  halfHeight = 1
  /** How far round the focus the ground in the picture goes, along the world's axes (blocks). */
  get groundReach(): number {
    if (this.eyeShown > 0.5) return EYE_REACH
    const deep = this.halfHeight / Math.max(0.35, Math.sin(MathUtils.degToRad(this.viewPitch)))
    const yaw = MathUtils.degToRad(this.viewYaw)
    const sin = Math.abs(Math.sin(yaw))
    const cos = Math.abs(Math.cos(yaw))
    return Math.max(this.halfWidth * cos + deep * sin, this.halfWidth * sin + deep * cos)
  }
  /** Which of the 4 views (0..3). */
  quarter = 0
  private yaw = 45
  private aspect = 1
  /** Displayed zoom, easing towards `cfg.zoom`. */
  private zoomNow = 0

  constructor(private cfg: EngineConfig['camera']) {}

  /** Zoom actually shown right now (eases towards the configured one). */
  get currentZoom(): number {
    return this.zoomNow || this.zoomOverride || this.cfg.zoom
  }

  /** Shown instead of the player's zoom (title screen). */
  zoomOverride: number | null = null
  private glideLeft = 0
  private glideFor = 0

  /** Let zoom changes ease in slowly for a while. */
  glide(seconds: number): void {
    this.glideLeft = this.glideFor = seconds
  }

  get targetYaw(): number {
    return 45 + this.quarter * 90 + this.turned
  }

  /** Turned by hand away from the quarter's view (degrees). */
  turned = 0
  /** …what of it was left at the door of the room we are in: a room is entered with one of the four views. */
  private leftOutside = 0
  /** Looking up (+) or down from the eyes (degrees). */
  eyePitch = 0
  /** Is the view from the eyes on now (not in a room, not during a shot)? */
  private get fromEyes(): boolean {
    return this.view === 'eye' && !this.level && !this.shotGoal
  }

  /** Look around from the eyes: `turn` degrees to the right, `up` degrees up. Nothing in the other views. */
  lookBy(turn: number, up: number): void {
    if (!this.fromEyes) return
    this.turnBy(turn)
    this.eyePitch = MathUtils.clamp(this.eyePitch + up, -this.cfg.eyePitchMax, this.cfg.eyePitchMax)
  }

  /** Go round what is looked at in the other views: `turn` degrees, to see more of what is on the right, `up` degrees up to the sky. */
  orbitBy(turn: number, up: number): void {
    if (this.fromEyes || this.shotGoal) return
    this.turnBy(turn)
    if (up && !this.level) this.tiltBy(up)
  }

  private turnBy(turn: number): void {
    this.turned -= turn
    // (the look follows the hand at once: only the quarter turns ease in)
    this.yaw -= turn
    // (whole turns say nothing of where it looks, and would be unwound on the way to a shot or into a room)
    const round = Math.round(this.turned / 360) * 360
    this.turned -= round
    this.yaw -= round
  }

  /** Let the nearest of the four views be the one we are in; returns how far from it we had turned. */
  straighten(): number {
    const near = Math.round(this.turned / 90)
    const rest = this.turned - near * 90
    this.quarter += near
    this.turned = 0
    return rest
  }

  /**
   * A cinematic shot blended over the usual view (dialogue close-ups): where to look, how close,
   * from which side and how low. Everything closer to the camera than `clip` blocks in front of the
   * focus is cut away, so trees and walls never hide the faces. Change it any time; `cut(on)` blends.
   */
  readonly shot = { target: new Vector3(), zoom: 4, pitch: 14, yaw: 45, clip: DEFAULT_CLIP, indoors: false, clear: 0 }
  /** Is what stands in front of a shot cut away? Not in a room: its own walls step aside, and a cut would slice the floor. */
  cutsAway = true
  private shotGoal = 0
  private shotT = 0
  private shotSeconds = 1
  /** How far the shot is blended in (0…1, eased). */
  shotWeight = 0

  /** Blend into the shot (`on`) or back to the usual view, over `seconds`. */
  cut(on: boolean, seconds = 1): void {
    this.shotGoal = on ? 1 : 0
    this.shotSeconds = Math.max(0.01, seconds)
  }

  /** Shots taken and not ended yet, oldest first: the camera shows the newest. */
  private takes: CameraShot[] = []

  /**
   * Take a shot: it starts as the view is now and blends in over `seconds`; move it by writing its fields, any
   * frame. Shots from several places stack: the newest is shown, and when it ends the one before it is, or the
   * usual view when none is left. (`shot` and `cut` above are what the camera itself reads.)
   */
  take(seconds = 1, clip = DEFAULT_CLIP): CameraShot {
    const take: CameraShot = {
      target: (this.takes.length ? this.shot.target : this.target).clone(),
      zoom: this.shownZoom,
      pitch: this.viewPitch,
      yaw: this.viewYaw,
      clip,
      indoors: false,
      clear: 0,
      end: (over = 1) => {
        const i = this.takes.indexOf(take)
        if (i < 0) return
        this.takes.splice(i, 1)
        if (!this.takes.length) this.cut(false, over)
      },
    }
    this.takes.push(take)
    this.cut(true, seconds)
    return take
  }

  /** Is some shot taken (and not ended)? */
  get taken(): boolean {
    return this.takes.length > 0
  }

  /** Yaw and pitch actually shown (degrees), with the shot blended in. */
  viewYaw = 45
  viewPitch = 30
  /** How far the camera stands from what it looks at (blocks). */
  viewDistance = 1
  /** Zoom shown right now, the shot included. */
  shownZoom = 1

  /** Horizontal direction the camera looks along (unit XZ). */
  /** Where the camera stands. */
  get eye(): Vector3 {
    return this.camera.position
  }

  forwardXZ(): { x: number; z: number } {
    const yaw = MathUtils.degToRad(this.viewYaw)
    return { x: -Math.sin(yaw), z: -Math.cos(yaw) }
  }

  /** Tilted up from the usual pitch by this many degrees, to see the horizon and the sky. */
  tilt = 0
  /** No tilting here (a room). */
  get level(): boolean {
    return this.levelled
  }
  set level(on: boolean) {
    if (on === this.levelled) return
    this.levelled = on
    // (out again one looks the way one did)
    if (on) this.leftOutside = this.straighten()
    else {
      this.turned += this.leftOutside
      this.leftOutside = 0
    }
  }
  private levelled = false
  private tiltNow = 0
  private floor = 0
  /** Height of the ground at (x, z): looking up, the camera stays above it. */
  groundAt?: (x: number, z: number) => number
  /** Top of the building at (x, z), 0 where there is none: behind one the camera looks over it. */
  roofAt?: (x: number, z: number) => number
  /** The pitch shown (degrees), and how fast it changes: up over a roof and back down. */
  private readonly over: Spring = { x: 0, v: 0 }

  /** The view chosen: from above, level with the horizon, or from the eyes (viewModes.ts). */
  view: ViewMode = 'top'
  /** How far the view from the eyes is blended in (0…1); 0 in a room and during a shot. */
  eyeShown = 0
  /** Where the eyes of who is followed are now (world); null: nobody knows, `eyeHeight` over the focus then. */
  eyesAt: Readonly<Vector3> | null = null
  /** Whose they are: the figure as it is drawn. */
  seenBy: Object3D | null = null
  setView(mode: ViewMode): void {
    // (another view starts straight: the nearest of the four to where one looked)
    if (mode !== 'eye') {
      this.straighten()
      this.leftOutside = this.eyePitch = 0
    }
    this.view = mode
    this.tilt = viewTilt(mode, this.cfg.pitch, this.cfg.minPitch)
  }

  tiltBy(degrees: number): void {
    const { pitch, minPitch, maxPitch } = this.cfg
    this.tilt = MathUtils.clamp(this.tilt + degrees, Math.min(0, pitch - maxPitch), Math.max(0, pitch - minPitch))
  }

  /** The lowest pitch (radians) at which nothing of the ground comes between the camera and `look`. */
  private clearPitch(yaw: number, dist: number): number {
    if (!this.groundAt) return 0
    let need = 0
    for (let i = 1; i <= CLEAR_STEPS; i++) {
      const d = (dist * i) / CLEAR_STEPS
      const rise = this.groundAt(this.viewTarget.x + Math.sin(yaw) * d, this.viewTarget.z + Math.cos(yaw) * d) + this.cfg.clearance - this.viewTarget.y
      if (rise > 0) need = Math.max(need, Math.atan2(rise, d))
    }
    return need
  }

  /** The pitch (degrees) from which one sees over the buildings and the hills in front of what is looked at. */
  private pitchOver(yaw: number, dist: number, base: number): number {
    const c = this.cfg
    if (this.level || !this.roofAt || !this.groundAt || c.seeOver <= base || this.view === 'eye') return base
    const { x, y, z } = this.viewTarget
    const sin = Math.sin(yaw)
    const cos = Math.cos(yaw)
    let need = 0
    for (let d = ROOF_STEP; d < dist; d += ROOF_STEP) {
      const top = Math.max(this.groundAt(x + sin * d, z + cos * d), this.roofAt(x + sin * d, z + cos * d))
      need = Math.max(need, (top + c.seeOverBy - y) / d)
    }
    return Math.min(c.seeOver, Math.max(base, MathUtils.radToDeg(Math.atan(need))))
  }

  /** To this one of the four views (0…3, and round again), the short way. */
  face(quarter: number): void {
    const from = this.quarter + this.turned / 90
    this.quarter = quarter + Math.round((from - quarter) / 4) * 4
    this.turned = this.leftOutside = 0
  }

  /** To the next of the four views that way (from the eyes: a quarter turn from where they look). */
  rotate(steps: number): void {
    if (!steps) return
    if (this.turned && !this.fromEyes) {
      const at = this.turned / 90
      this.quarter += steps > 0 ? Math.floor(at + 1e-6) : Math.ceil(at - 1e-6)
      this.turned = 0
    }
    this.quarter += steps
  }

  zoomBy(wheelDelta: number): void {
    this.zoomTimes(Math.exp(-wheelDelta * this.cfg.zoomSpeed))
  }

  /** Zoom by a factor (a pinch: above 1 = closer). */
  zoomTimes(factor: number): void {
    const c = this.cfg
    c.zoom = MathUtils.clamp(c.zoom * factor, c.minZoom, c.maxZoom)
  }

  /** Screen-relative movement → world XZ (for panning or "up = away from camera" controls). */
  screenToWorldDir(right: number, up: number, out = new Vector3()): Vector3 {
    const yaw = MathUtils.degToRad(this.viewYaw)
    // forward = direction the camera looks, projected on the ground
    const fx = -Math.sin(yaw)
    const fz = -Math.cos(yaw)
    out.set(fx * up + -fz * right, 0, fz * up + fx * right)
    return out
  }

  resize(width: number, height: number): void {
    this.aspect = width / Math.max(1, height)
  }

  private shakeAmp = 0
  private shakeLeft = 0
  private shakeFor = 0
  private shakeTime = 0
  /** The focus of the rendered camera, including tilt and cinematic framing. */
  readonly viewTarget = new Vector3()

  /** A short camera shake (blocks of amplitude, fading out over `seconds`). */
  shake(amplitude: number, seconds: number): void {
    const now = this.shakeLeft > 0 ? this.shakeAmp * (this.shakeLeft / this.shakeFor) : 0
    if (seconds <= 0 || amplitude < now) return
    this.shakeAmp = amplitude
    this.shakeLeft = this.shakeFor = seconds
  }

  update(dt: number): void {
    const c = this.cfg
    const k = 1 - Math.exp(-c.rotateSmoothing * dt)
    this.yaw += (this.targetYaw - this.yaw) * k

    const zoom = this.zoomOverride ?? c.zoom
    if (!this.zoomNow) this.zoomNow = zoom
    this.glideLeft = Math.max(0, this.glideLeft - dt)
    const done = this.glideLeft > 0 ? 1 - this.glideLeft / this.glideFor : 1
    this.zoomNow *= Math.pow(zoom / this.zoomNow, 1 - Math.exp(-c.zoomSmoothing * done * done * dt))
    // the shot, eased in and out
    this.shotT = MathUtils.clamp(this.shotT + (Math.sign(this.shotGoal - this.shotT) * dt) / this.shotSeconds, 0, 1)
    const w = (this.shotWeight = this.shotT * this.shotT * (3 - 2 * this.shotT))
    const s = this.shot
    const top = this.takes[this.takes.length - 1]
    if (top) {
      s.target.copy(top.target)
      s.zoom = top.zoom
      s.pitch = top.pitch
      s.yaw = top.yaw
      s.clip = top.clip
      s.indoors = top.indoors
      s.clear = top.clear
    }
    const shown = w > 0 ? this.zoomNow * Math.pow(s.zoom / this.zoomNow, w) : this.zoomNow
    this.viewYaw = this.yaw + w * (((((s.yaw - this.yaw) % 360) + 540) % 360) - 180)
    this.tiltNow += ((this.level ? 0 : this.tilt) - this.tiltNow) * (1 - Math.exp(-c.tiltSmoothing * dt))
    const base = MathUtils.clamp(c.pitch - this.tiltNow, c.minPitch, Math.max(c.pitch, c.maxPitch))
    this.shownZoom = shown
    const half = c.viewSize / 2 / shown
    this.halfHeight = half
    this.halfWidth = half * this.aspect

    const yaw = MathUtils.degToRad(this.viewYaw)
    const dist = miniatureDistance(half, c.fov)
    this.viewDistance = dist
    this.viewTarget.copy(this.target)
    // tilted up: the focus sinks in the picture, the sky comes in over it; hills don't get in between
    const up = c.pitch > c.minPitch ? Math.max(0, this.tiltNow) / (c.pitch - c.minPitch) : 0
    this.viewTarget.y += up * up * half * c.skyLift
    const floor = this.tiltNow > 0.5 ? Math.min(c.pitch, MathUtils.radToDeg(this.clearPitch(yaw, dist))) : 0
    this.floor += (floor - this.floor) * (1 - Math.exp(-c.tiltSmoothing * dt))
    // (looked up on purpose, one sees what one sees; a few degrees are only the hand's)
    const sky = MathUtils.smoothstep(this.tiltNow, c.seeOverTilt / 2, c.seeOverTilt)
    const over = sky < 1 ? MathUtils.lerp(this.pitchOver(yaw, dist, base), base, sky) : base
    if (!this.over.x) this.over.x = base
    spring(this.over, over, c.seeOverTime, dt)
    const usual = Math.max(base, this.floor, this.over.x)
    this.viewPitch = usual + (s.pitch - usual) * w
    const pitch = MathUtils.degToRad(this.viewPitch)
    if (w > 0) this.viewTarget.lerp(s.target, w)
    // Blend the close-up cut with the framing. A portrait cut applied at
    // full strength during a wide shot slices through the foreground.
    // from the eyes: the camera comes to the head and looks ahead, level, through a wide lens (the usual view in a
    // room and during a shot)
    const eyes = this.fromEyes ? 1 : 0
    this.eyeShown += (eyes - this.eyeShown) * (1 - Math.exp(-c.eyeSmoothing * dt))
    const e = this.eyeShown > 0.001 ? this.eyeShown : 0
    const near = e > 0.5 ? c.eyeNear : this.cutsAway || s.indoors ? shotNear(dist, s.clip, this.shotGoal ? w : 0) : 0.4
    const far = dist + 240
    const fov = e > 0.999 ? c.eyeFov : c.fov + (c.eyeFov - c.fov) * e
    const p = this.camera
    if (p.fov !== fov || p.aspect !== this.aspect || p.near !== near || p.far !== far) {
      p.fov = fov
      p.aspect = this.aspect
      p.near = near
      p.far = far
      p.updateProjectionMatrix()
    }
    if (this.shakeLeft > 0) {
      this.shakeLeft = Math.max(0, this.shakeLeft - dt)
      this.shakeTime += dt
      const a = this.shakeAmp * (this.shakeLeft / this.shakeFor)
      this.viewTarget.x += Math.sin(this.shakeTime * 61) * a
      this.viewTarget.y += Math.sin(this.shakeTime * 47 + 1.3) * a * 0.6
      this.viewTarget.z += Math.cos(this.shakeTime * 53) * a
    }
    const cam = this.camera
    cam.position.set(
      this.viewTarget.x + dist * Math.cos(pitch) * Math.sin(yaw),
      this.viewTarget.y + dist * Math.sin(pitch),
      this.viewTarget.z + dist * Math.cos(pitch) * Math.cos(yaw),
    )
    if (e > 0) {
      const fx = -Math.sin(yaw)
      const fz = -Math.cos(yaw)
      const eye = this.eyeAt
      if (this.eyesAt) eye.copy(this.eyesAt)
      else eye.set(this.target.x, this.target.y + c.eyeHeight, this.target.z)
      eye.x += fx * c.eyeAhead
      eye.z += fz * c.eyeAhead
      const up = MathUtils.degToRad(this.eyePitch)
      const reach = c.eyeReach * Math.cos(up)
      const ahead = this.eyeLook.set(eye.x + fx * reach, eye.y + c.eyeReach * Math.sin(up), eye.z + fz * reach)
      cam.position.lerp(eye, e)
      cam.lookAt(ahead.lerp(this.viewTarget, 1 - e))
    } else cam.lookAt(this.viewTarget)
  }
  private readonly eyeAt = new Vector3()
  private readonly eyeLook = new Vector3()
}
