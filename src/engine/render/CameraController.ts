import { Vector3 } from 'three'
import type { EngineConfig } from '../engineConfig'
import type { Entities } from '../ecs/Entities'
import { LOOK_BUTTON, type Input } from '../input/Input'
import type { Entity, TickContext } from '../types'
import type { WorldService } from '../world/WorldService'
import type { IsoCamera } from './IsoCamera'
import { OwnEyes } from './ownHead'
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
  lookDrag: 'camera:lookDrag',
}

/** The right button let go before the mouse has moved so far (pixels) was a click, not a drag. */
const CLICK = 8

const AXES = ['x', 'y', 'z'] as const

/**
 * Where the camera looks: chases a followed entity (with look-ahead), or pans freely with keys.
 * The right stick, or the mouse with the right button held, turns it freely to any side and tilts it up to the sky and down;
 * Z/X rotate to the next of the four views, PageUp/PageDown tilt, the wheel zooms. From the eyes the mouse is captured and
 * looks around by itself; a click of the right button (or Escape) gives the cursor back, another takes the mouse again.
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
  /** The right button went down and has not come up yet, and how far the mouse has moved since. */
  private pressed = false
  private dragged = 0
  private readonly ownEyes: OwnEyes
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
    this.ownEyes = new OwnEyes(cfg)
    input.define(ACTIONS.rotL, ['KeyZ'], 'engine', 'Камера: повернуть влево')
    input.define(ACTIONS.rotR, ['KeyX'], 'engine', 'Камера: повернуть вправо')
    input.define(ACTIONS.up, ['KeyW', 'ArrowUp'], 'engine')
    input.define(ACTIONS.down, ['KeyS', 'ArrowDown'], 'engine')
    input.define(ACTIONS.left, ['KeyA', 'ArrowLeft'], 'engine')
    input.define(ACTIONS.right, ['KeyD', 'ArrowRight'], 'engine')
    input.define(ACTIONS.tiltUp, ['PageUp', 'LookUp'], 'engine', 'Камера: выше, к небу')
    input.define(ACTIONS.tiltDown, ['PageDown', 'LookDown'], 'engine', 'Камера: ниже, к земле')
    input.define(ACTIONS.lookDrag, [LOOK_BUTTON], 'engine')
    iso.groundAt = (x, z) => world.surfaceY(x, z)
    // the camera is the director's during a shot (dialogue close-ups)
    const quarter = (way: number) => !this.cinematic && !iso.shotWeight && !this.stickLooks() && iso.rotate(way)
    input.on(ACTIONS.rotL, () => quarter(-1))
    input.on(ACTIONS.rotR, () => quarter(1))
    // two fingers turned on a touch screen
    input.onTilt = (dy) => !iso.shotWeight && (iso.view === 'eye' ? iso.lookBy(0, -dy * cfg.touchTilt) : iso.orbitBy(0, -dy * cfg.touchTilt))
    input.on(ACTIONS.lookDrag, () => {
      this.pressed = true
      // (what the mouse has gone since the last frame, it went before)
      const { dx, dy } = input.mouseLook
      this.dragged = -Math.abs(dx) - Math.abs(dy)
    })
    input.onLookEnd = () => this.letGo()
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
      // (from one room straight into another: it too is entered with one of the four views)
      if (this.iso.level) this.iso.straighten()
      this.onRoom?.()
    }
    return () => {
      if (this.room === room) this.room = null
    }
  }

  /**
   * The zoom at which the room we are in fills the picture (null: none is kept in it). Seen the way it is entered: the
   * four views are alike in this, and turned by hand between them it would come closer and never go back.
   */
  roomZoom(): number | null {
    const { room, iso, cfg, roomView } = this
    if (!room) return null
    roomView.yaw = 45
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

  /** Is the camera the player's to turn: no shot, no title, no window over it? */
  private inHand(): boolean {
    return !this.cinematic && !this.iso.shotWeight && !this.still?.()
  }

  /** The right stick, pushed, turns the camera itself (`turn`): whoever has bound it to the quarter turns gets none of them then. */
  private stickLooks(): boolean {
    const { x, y } = this.input.look
    return (x !== 0 || y !== 0) && this.inHand()
  }

  /**
   * The camera turned freely, from the eyes and round the player alike: with the right stick, and with the mouse while
   * the right button is held. From the eyes the mouse is also captured (unless the cursor was asked for: a click of the
   * right button without a drag), and given back whenever the view is not from the eyes — whenever, not on the way out:
   * the browser may hand the mouse over late, with a window already open, and its buttons would get no clicks.
   */
  private turn(dt: number): void {
    const { iso, cfg, input } = this
    const look = input.mouseLook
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
    const held = input.isDown(ACTIONS.lookDrag)
    const { dx, dy } = look
    look.dx = look.dy = 0
    const free = this.inHand()
    if ((dx || dy) && (look.locked ? eyes : held && free)) {
      if (eyes) iso.lookBy(dx * cfg.eyeLook, -dy * cfg.eyeLook)
      else iso.orbitBy(dx * cfg.turnDrag, -dy * cfg.tiltDrag)
    }
    // (let go without a word of it, the window having lost the keys: no click)
    if (!held) this.pressed = false
    else this.dragged += Math.abs(dx) + Math.abs(dy)
    const stick = input.look
    if (!free || (!stick.x && !stick.y)) return
    if (eyes) return iso.lookBy(stick.x * cfg.eyeStick * dt, -stick.y * cfg.eyeStickUp * dt)
    // (a thumb never goes quite sideways: what little it goes the other way is not meant)
    const x = Math.abs(stick.x) < Math.abs(stick.y) * cfg.stickStraight ? 0 : stick.x
    const y = Math.abs(stick.y) < Math.abs(stick.x) * cfg.stickStraight ? 0 : stick.y
    iso.orbitBy(x * cfg.turnStick * dt, -y * cfg.tiltSpeed * dt)
  }

  /** The right button came up. Told by the event itself and not seen in a frame: Safari gives the mouse only then. */
  private letGo(): void {
    if (!this.pressed) return
    this.pressed = false
    const { dx, dy } = this.input.mouseLook
    if (this.dragged + Math.abs(dx) + Math.abs(dy) < CLICK && this.fromEyes()) this.swapCursor()
  }

  /** From the eyes: the cursor back, or the mouse taken again. */
  private swapCursor(): void {
    const look = this.input.mouseLook
    this.cursor = look.locked
    this.asked = !this.cursor
    if (this.cursor) look.release()
    else look.capture()
  }

  /** Up to the sky and back with the keys. */
  private tilt(dt: number): void {
    const { iso, cfg, input } = this
    const way = Number(input.isDown(ACTIONS.tiltUp)) - Number(input.isDown(ACTIONS.tiltDown))
    if (!way || !this.inHand()) return
    if (iso.view === 'eye') iso.lookBy(0, way * cfg.tiltSpeed * dt)
    else iso.orbitBy(0, way * cfg.tiltSpeed * dt)
  }

  update(ctx: TickContext): void {
    const { iso, cfg } = this
    const fe = this.follow
    iso.subject = null
    iso.eyesAt = iso.seenBy = null
    const indoors = this.insideRoom()
    iso.cutsAway = !indoors
    iso.level = indoors || !!this.cinematic
    this.tilt(ctx.dt)
    this.turn(ctx.dt)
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
      iso.seenBy = fe.view
      iso.eyesAt = this.ownEyes.of(fe.view, ctx.dt)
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
