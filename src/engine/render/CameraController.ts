import { Vector3 } from 'three'
import type { EngineConfig } from '../engineConfig'
import type { Entities } from '../ecs/Entities'
import type { Input } from '../input/Input'
import type { Entity, TickContext } from '../types'
import type { WorldService } from '../world/WorldService'
import type { IsoCamera } from './IsoCamera'
import { frameRoom, roomHalf, type RoomBounds } from './roomFrame'
import { spring, type Spring } from './spring'

const ACTIONS = {
  rotL: 'camera:rotateLeft',
  rotR: 'camera:rotateRight',
  up: 'camera:panUp',
  down: 'camera:panDown',
  left: 'camera:panLeft',
  right: 'camera:panRight',
  tiltUp: 'camera:tiltUp',
  tiltDown: 'camera:tiltDown',
  tiltDrag: 'camera:tiltDrag',
}

const AXES = ['x', 'y', 'z'] as const

/**
 * Where the camera looks: chases a followed entity (with look-ahead), or pans freely with keys.
 * Z/X (or the right stick) rotate in 90° steps, PageUp/PageDown, the right stick or dragging with the
 * right button tilt it up to the sky and back, the wheel zooms. From the eyes the right stick looks around, and so does
 * the mouse, which is captured; the right button (or Escape) gives the cursor back, the right button takes the mouse again.
 */
export class CameraController {
  /** Entity the camera follows (`api.render.follow`). */
  follow: Entity | null = null
  /** False until the camera got a sensible place (island center or a followed entity). */
  placed = false
  /** The title's drifting camera: circles `center` (default: the island's middle), seen `shift` of the picture's width right of its middle. */
  cinematic: { zoom: number; orbit: number; orbitSpeed: number; shift: number; center?: { x: number; z: number } } | null = null
  /** Rooms are small: the drift holds still inside one. */
  insideRoom: () => boolean = () => false
  private angle = 0
  /** Where the pointer was on the last frame of a tilting drag; null: not dragging. */
  private dragY: number | null = null
  /** From the eyes the mouse is captured to look around with; the right button (or Escape) gave the cursor back. */
  private cursor = false
  /** The mouse was asked for and the browser has not given it (it refuses without a key or a click): not asked again every frame. */
  private asked = false
  /** Called after a wheel zoom (the debug panel shows the zoom value). */
  onZoom?: () => void
  /** A window is open: no tilting. */
  still?: () => boolean
  /** Something on the screen wants the cursor (any window, a scene, a hold on the player): the mouse is not captured. */
  busy?: () => boolean
  private dir = new Vector3()
  private vel = new Vector3()
  /** The focus on its way after who is followed, an axis each. */
  private chase: Record<'x' | 'y' | 'z', Spring> = { x: { x: 0, v: 0 }, y: { x: 0, v: 0 }, z: { x: 0, v: 0 } }
  private last = new Vector3()
  private subject = new Vector3()
  private goal = new Vector3()

  constructor(
    private iso: IsoCamera,
    private cfg: EngineConfig['camera'],
    private input: Input,
    private entities: Entities,
    private world: WorldService,
    private interior: EngineConfig['interior'],
  ) {
    input.define(ACTIONS.rotL, ['KeyZ', 'LookLeft'], 'engine', 'Камера: повернуть влево')
    input.define(ACTIONS.rotR, ['KeyX', 'LookRight'], 'engine', 'Камера: повернуть вправо')
    input.define(ACTIONS.up, ['KeyW', 'ArrowUp'], 'engine')
    input.define(ACTIONS.down, ['KeyS', 'ArrowDown'], 'engine')
    input.define(ACTIONS.left, ['KeyA', 'ArrowLeft'], 'engine')
    input.define(ACTIONS.right, ['KeyD', 'ArrowRight'], 'engine')
    input.define(ACTIONS.tiltUp, ['PageUp', 'LookUp'], 'engine', 'Камера: выше, к небу')
    input.define(ACTIONS.tiltDown, ['PageDown', 'LookDown'], 'engine', 'Камера: ниже, к земле')
    input.define(ACTIONS.tiltDrag, ['Mouse2'], 'engine')
    iso.groundAt = (x, z) => world.surfaceY(x, z)
    // the camera is the director's during a shot (dialogue close-ups)
    const quarter = (way: number) => !this.cinematic && !iso.shotWeight && !this.stickLooks() && iso.rotate(way)
    input.on(ACTIONS.rotL, () => quarter(-1))
    input.on(ACTIONS.rotR, () => quarter(1))
    // two fingers turned on a touch screen
    input.onTilt = (dy) => !iso.level && !iso.shotWeight && (iso.view === 'eye' ? iso.lookBy(0, -dy * cfg.touchTilt) : iso.tiltBy(-dy * cfg.touchTilt))
    // from the eyes the right button gives the cursor back, and takes the mouse again
    input.on(ACTIONS.tiltDrag, () => {
      if (!this.fromEyes()) return
      this.cursor = input.mouseLook.locked
      this.asked = !this.cursor
      if (this.cursor) input.mouseLook.release()
      else input.mouseLook.capture()
    })
    input.mouseLook.onLost = () => (this.cursor = true)
    input.onTwist = (dir) => !this.cinematic && !iso.shotWeight && iso.rotate(dir)
  }

  /** The room kept in the picture (`keepIn`), and the last one there was. */
  private room: RoomBounds | null = null
  private lastRoom: RoomBounds | null = null
  private readonly roomView = { yaw: 0, pitch: 0, aspect: 1 }
  /** The next picture is taken from the right place at once: no sweep there. */
  private arrived = false
  /** Another room is to be kept in the picture (or this one has grown). */
  onRoom?: () => void

  /** Keep this room in the picture while the player is in it, until the returned function is called. */
  keepIn(room: RoomBounds): () => void {
    const last = this.lastRoom
    const same = last && last.x0 === room.x0 && last.z0 === room.z0 && last.x1 === room.x1 && last.z1 === room.z1 && last.y1 === room.y1
    this.room = this.lastRoom = room
    if (!same) {
      this.arrived = true
      this.onRoom?.()
    }
    return () => {
      if (this.room === room) this.room = null
    }
  }

  /** The zoom at which the room we are in fills the picture (null: none is kept in it). */
  roomZoom(): number | null {
    const { room, iso, cfg, roomView } = this
    if (!room) return null
    roomView.yaw = iso.targetYaw
    roomView.pitch = cfg.pitch
    roomView.aspect = iso.halfWidth / iso.halfHeight
    return cfg.viewSize / 2 / roomHalf(room, roomView, this.interior.frame.high)
  }

  /** Point the camera at the middle of the island. */
  center(): void {
    const v = this.world.voxels
    const x = v.sizeX / 2
    const z = v.sizeZ / 2
    this.iso.target.set(x, this.world.surfaceY(x, z), z)
    this.placed = true
  }

  /** Jump straight to the followed entity (after a teleport: no sweep across the map). */
  snap(): void {
    const fe = this.follow
    if (!fe?.transform) return
    // the drawn figure is what is chased, and it stands where it was until it is drawn again
    fe.view?.position.set(fe.transform.x, fe.transform.y, fe.transform.z)
    this.iso.target.set(fe.transform.x, fe.transform.y + this.cfg.focusHeight, fe.transform.z)
    this.last.set(fe.transform.x, fe.transform.y, fe.transform.z)
    this.vel.set(0, 0, 0)
    this.rest()
    this.arrived = true
  }

  /** The focus stands still where it is. */
  private rest(): void {
    this.chase.x.v = this.chase.y.v = this.chase.z.v = 0
  }

  /** Is the picture seen from the eyes, with nothing else holding the camera or the mouse? */
  private fromEyes(): boolean {
    const iso = this.iso
    return iso.view === 'eye' && !iso.level && !iso.shotWeight && !this.cinematic && !this.still?.() && !this.busy?.()
  }

  /** From the eyes the right stick, pushed, is the look itself (`eyes`), not the button of the quarter turns. */
  private stickLooks(): boolean {
    const { x, y } = this.input.look
    return (x !== 0 || y !== 0) && this.fromEyes()
  }

  /**
   * From the eyes the right stick looks around, and the mouse is the look too: captured (unless the cursor was asked for), and given back whenever the
   * view is not from the eyes — whenever, not on the way out: the browser may hand the mouse over late, with a
   * window already open, and its buttons would get no clicks.
   */
  private eyes(dt: number): void {
    const { iso, cfg } = this
    const look = this.input.mouseLook
    const eyes = this.fromEyes()
    if (iso.view !== 'eye') this.cursor = false
    if (!eyes) {
      look.release()
      this.asked = false
    } else if (look.locked) this.asked = false
    else if (!this.cursor && !this.asked) {
      this.asked = true
      look.capture()
    }
    if (look.locked && eyes && (look.dx || look.dy)) iso.lookBy(look.dx * cfg.eyeLook, -look.dy * cfg.eyeLook)
    look.dx = look.dy = 0
    const stick = this.input.look
    if (eyes && (stick.x || stick.y)) iso.lookBy(stick.x * cfg.eyeStick * dt, -stick.y * cfg.eyeStickUp * dt)
  }

  private tilt(dt: number): void {
    const { iso, cfg, input } = this
    if (this.still?.()) return void (this.dragY = null)
    // from the eyes the same keys look up and down (the stick and the mouse look around: `eyes`)
    const eyes = iso.view === 'eye'
    const stick = !eyes && Math.abs(input.look.y) > Math.abs(input.look.x) ? -input.look.y : 0
    const way = Number(input.isDown(ACTIONS.tiltUp)) - Number(input.isDown(ACTIONS.tiltDown)) + stick
    if (way) eyes ? iso.lookBy(0, way * cfg.tiltSpeed * dt) : iso.tiltBy(way * cfg.tiltSpeed * dt)
    if (eyes || !input.isDown(ACTIONS.tiltDrag)) {
      this.dragY = null
      return
    }
    const y = input.pointer.y
    if (this.dragY !== null && y !== this.dragY) iso.tiltBy((this.dragY - y) * cfg.tiltDrag)
    this.dragY = y
  }

  update(ctx: TickContext): void {
    const { iso, cfg } = this
    const fe = this.follow
    iso.subject = null
    const indoors = this.insideRoom()
    iso.cutsAway = !indoors
    iso.level = indoors || !!this.cinematic
    if (!iso.level && !iso.shotWeight) this.tilt(ctx.dt)
    else this.dragY = null
    this.eyes(ctx.dt)
    const drift = indoors ? null : this.cinematic
    iso.zoomOverride = drift ? drift.zoom : null
    if (drift) {
      const v = this.world.voxels
      this.angle += ((drift.orbitSpeed * Math.PI) / 180) * ctx.dt
      const cx = drift.center?.x ?? v.sizeX / 2
      const cz = drift.center?.z ?? v.sizeZ / 2
      const x = cx + Math.cos(this.angle) * drift.orbit
      const z = cz + Math.sin(this.angle) * drift.orbit
      this.goal.set(x, this.world.surfaceY(Math.floor(cx), Math.floor(cz)), z)
      // (a narrower picture has less room beside the menu: a square one shifts nothing)
      const room = Math.min(1, Math.max(0, (iso.halfWidth / iso.halfHeight - 1) / 0.6))
      iso.screenToWorldDir(1, 0, this.dir)
      this.rest()
      this.goal.addScaledVector(this.dir, -drift.shift * room * 2 * iso.halfWidth)
      // Far away (the title just opened): cut, don't sweep.
      if (iso.target.distanceToSquared(this.goal) > 9) iso.target.copy(this.goal)
      else iso.target.lerp(this.goal, Math.min(1, ctx.dt * 2))
    } else if (fe && this.entities.world.has(fe) && fe.view) {
      // Smoothed velocity of the followed view → look ahead in the direction of travel.
      const pos = fe.view.position
      if (ctx.dt > 0) {
        const kv = 1 - Math.exp(-cfg.lookAheadSmoothing * ctx.dt)
        this.vel.x += ((pos.x - this.last.x) / ctx.dt - this.vel.x) * kv
        this.vel.z += ((pos.z - this.last.z) / ctx.dt - this.vel.z) * kv
      }
      this.last.copy(pos)
      iso.subject = this.subject.set(pos.x, pos.y + cfg.focusHeight, pos.z)
      if (Math.hypot(this.vel.x, this.vel.z) > 30) this.vel.set(0, 0, 0) // a teleport, not travel
      this.goal.set(pos.x + this.vel.x * cfg.lookAhead, pos.y + cfg.focusHeight, pos.z + this.vel.z * cfg.lookAhead)
      if (indoors && this.room) frameRoom(this.room, iso, this.goal, this.interior.frame, this.goal)
      if (this.arrived) {
        iso.target.copy(this.goal)
        this.rest()
        this.arrived = false
      }
      // critically damped: it gets going and stops as softly as it can without ever swinging past
      const late = 1 / cfg.followSmoothing
      for (const axis of AXES) {
        const s = this.chase[axis]
        s.x = iso.target[axis]
        spring(s, this.goal[axis], late, ctx.dt)
        iso.target[axis] = s.x
      }
    } else {
      const i = this.input
      const r = Number(i.isDown(ACTIONS.right)) - Number(i.isDown(ACTIONS.left))
      const u = Number(i.isDown(ACTIONS.up)) - Number(i.isDown(ACTIONS.down))
      if (r || u) {
        iso.screenToWorldDir(r, u, this.dir).normalize()
        iso.target.addScaledVector(this.dir, (cfg.panSpeed / cfg.zoom) * ctx.dt)
        const v = this.world.voxels
        iso.target.x = Math.max(0, Math.min(v.sizeX, iso.target.x))
        iso.target.z = Math.max(0, Math.min(v.sizeZ, iso.target.z))
      }
      // Ease the focus height towards the ground under it.
      const ground = this.world.surfaceY(iso.target.x, iso.target.z)
      iso.target.y += (ground - iso.target.y) * Math.min(1, ctx.dt * 4)
    }
    const wheel = this.input.consumeWheel()
    const pinch = this.input.consumePinch()
    if ((wheel || pinch !== 1) && !this.cinematic && !iso.shotWeight) {
      if (wheel) iso.zoomBy(wheel)
      if (pinch !== 1) iso.zoomTimes(pinch)
      this.onZoom?.()
    }
    // no farther out than the room fills the picture, however the window or the view has changed
    const fills = indoors ? this.roomZoom() : null
    if (fills !== null) cfg.zoom = Math.max(cfg.zoom, Math.min(fills, cfg.maxZoom))
  }
}
