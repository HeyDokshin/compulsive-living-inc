/**
 * Someone of the story (`visitors:people`) who keeps a room and sits at a desk in it: put into the chair while the
 * player is in the room, gone from it when they leave, so there is never a second one. Whoever else needs them — a
 * scene, a lesson outside — has them; then the chair is empty, and they are back in it as soon as they are free.
 */
import type { PluginApi } from '../engine/plugins/PluginApi'
import type { InteractionDef } from '../engine/interact/Interactions'
import type { Entity } from '../engine/types'

/** The chair: a point of the world, and which way one sits in it (radians). */
export interface Seat {
  x: number
  z: number
  rotY: number
}

/** How one sits there and heeds who comes in (a part of the plugin's config). */
export interface SeatLook {
  /** How high the seat's top is, and how high the hips are over the feet as one sits (blocks). */
  seat: number
  hips: number
  /** Turns to the visitor no further than this (degrees), this fast (1/s). */
  turn: number
  turnSpeed: number
  /** Seconds after the door before they look up and wave, and how long they wave. */
  notice: number
  wave: number
  /** They look at whoever is this near (blocks) and moving; so many seconds after that they write on. */
  near: number
  attention: number
}

/** What they write with: its model, and how it lies in the right paw (the paw's own axes and voxels, a twelfth of a block). */
export interface Prop {
  model: string
  at: readonly [number, number, number]
  turn: readonly [number, number, number]
  scale: number
}

/** The quill as one writes at a desk: its nib on the page, and the feather aside of the cheek. */
export const QUILL: Prop = { model: 'administration:quill', at: [-0.87, -1, 1.15], turn: [0.51, -0.69, 0.61], scale: 12 / 16 }

/**
 * Pointed at, whoever sits there is asked as their desk is (the rest of the interaction is the desk's own): from before
 * the desk, which stands between, so from two cells off.
 */
export const overDesk = (sitting: () => Entity | null): Pick<InteractionDef, 'entity' | 'reach' | 'when'> => ({
  entity: 'visitor',
  reach: 2,
  when: ({ target }) => !!target && target === sitting(),
})

export interface SeatedKeeper {
  /** The one in the chair, or null while they are wanted elsewhere. */
  readonly sitting: Entity | null
  /** What they write with is in the paw. */
  readonly penOut: boolean
  /** Someone came in: they will look up and wave. */
  greet(): void
  /** Each frame while the room is shown. */
  update(dt: number, seat: Seat, floor: number, visitor: Readonly<{ x: number; y: number; z: number }>): void
  /** The room is left. */
  leave(): void
}

type Obj = InstanceType<PluginApi['render']['three']['Object3D']>

/** The short way round (radians, −π…π). */
const around = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

/** How far one turns to someone there: their way, but no further than the chair goes (radians). */
export const turnTo = (seat: Seat, to: { x: number; z: number }, most: number): number =>
  seat.rotY + Math.max(-most, Math.min(most, around(Math.atan2(to.x - seat.x, to.z - seat.z) - seat.rotY)))

export function keepSeat(api: PluginApi, who: string, look: SeatLook, prop?: Prop): SeatedKeeper {
  const people = () => api.services.find('visitors:people') ?? null
  const pose = () => api.services.find('characters:pose') ?? null
  let mine: Entity | null = null
  let yaw = 0
  /** Seconds since someone came in (∞: long ago), and those still given to whoever moved near. */
  let since = Infinity
  let heed = 0
  let doing = ''
  let lastX = 0
  let lastZ = 0
  const act = (e: Entity, what: 'seated' | 'seatedWaveL' | 'writing') => {
    if (doing !== what) pose()?.set(e, (doing = what))
  }
  let pen: Obj | null = null
  let penOf: Entity['view']
  /** The pen is in the paw while they write or wave; there is none till the body has come, a moment after the entity. */
  const holdPen = (e: Entity) => {
    if (!prop) return
    if (pen?.parent && penOf === e.view) return void (pen.visible = doing !== 'seated')
    // (beside what is held in the fist, not in it: that would bend the arm the way a tool is carried)
    const paw = e.view?.getObjectByName('armR')?.parent
    if (!paw) return
    if (!pen) {
      pen = api.render.models.voxel(prop.model, { scale: prop.scale })
      pen.position.set(...prop.at)
      pen.rotation.set(...prop.turn)
    }
    penOf = e.view
    paw.add(pen)
    pen.visible = doing !== 'seated'
  }
  /** Someone calls them over: they are no longer the chair's, and their eyes are their own. */
  const letGo = (e: Entity): null => {
    pose()?.set(e, null)
    pose()?.gaze(e, undefined)
    pen?.removeFromParent()
    return (mine = null)
  }
  const sit = (seat: Seat, floor: number): Entity | null => {
    const v = people()
    if (!v) return null
    const about = v.get(who)
    if (about && about === mine) return v.there(who) ? mine : letGo(about)
    mine = null
    if (v.busy(who)) return null
    // (about on the island with nothing to do: here before you)
    mine = v.put(who, { x: seat.x, y: floor + look.seat - look.hips, z: seat.z, rotY: seat.rotY }) ?? null
    doing = ''
    yaw = seat.rotY
    return mine
  }
  return {
    get sitting() {
      return mine && people()?.get(who) === mine ? mine : null
    },
    get penOut() {
      return !!pen?.parent && pen.visible && !!this.sitting
    },
    greet() {
      since = 0
      heed = 0
    },
    update(dt, seat, floor, visitor) {
      const e = sit(seat, floor)
      if (!e?.transform) return
      const talk = api.services.find('cutscene:talk')
      const talking = !!talk?.active
      if (!api.interiors.changing) since += dt
      const moved = Math.abs(visitor.x - lastX) + Math.abs(visitor.z - lastZ) > 1e-3
      lastX = visitor.x
      lastZ = visitor.z
      const near = Math.hypot(visitor.x - seat.x, visitor.z - seat.z) < look.near
      heed = talking || (near && moved) ? look.attention : Math.max(0, heed - dt)
      const waving = since >= look.notice && since < look.notice + look.wave && !talking
      const looking = talking || waving || heed > 0
      act(e, waving ? 'seatedWaveL' : looking ? 'seated' : 'writing')
      holdPen(e)
      pose()?.gaze(e, looking ? visitor : null)
      // (a talk turns people about whole: one stays in the chair, which goes so far)
      const most = (look.turn * Math.PI) / 180
      let want = looking ? turnTo(seat, visitor, most) : seat.rotY
      if (talking && talk) want = seat.rotY + Math.max(-most, Math.min(most, around(talk.cheat(want) - seat.rotY)))
      yaw += around(want - yaw) * (1 - Math.exp(-look.turnSpeed * dt))
      e.transform.rotY = yaw
      e.transform.x = seat.x
      e.transform.z = seat.z
      e.transform.y = floor + look.seat - look.hips
    },
    leave() {
      if (mine && people()?.get(who) === mine) people()!.dismiss(who)
      pen?.removeFromParent()
      mine = null
      since = Infinity
    },
  }
}
