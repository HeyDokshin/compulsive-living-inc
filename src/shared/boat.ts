/** Ося's boat: its hull and oars in the scene, where it lies on the waves, who sits where in it. */
import type { HandSpot } from '../engine/models/skinnedTypes'
import type { PluginApi } from '../engine/plugins/PluginApi'
import type { Entity } from '../engine/types'
import { oarPoint, oarSwing, type OarAim, type Spot } from './boatAshore'
import { boatWake, type BoatPose } from './boatRide'

type Obj = InstanceType<PluginApi['render']['three']['Object3D']>

/** What the boat goes by: a part of the config of whoever has it (their schemas say what each is; the usual ones are in `BOAT`). */
export interface BoatSettings {
  boat: { model: string; deck: number; seat: number; draft: number; length: number; bowSeat: number; rowSeat: number; foredeck: number; foredeckHeight: number }
  rail: { along: number; height: number; apart: number }
  oars: {
    model: string
    apart: number
    height: number
    along: number
    blade: number
    restYaw: number
    restPitch: number
    inboard: number
    reach: number
    sweep: number
    take: number
    dip: number
    lift: number
    feather: number
    splash: number
  }
  hips: { osya: number }
  bob: number
  roll: number
  wakeSpacing: number
  wakeFullSpeed: number
  wakeEvery: number
}

/** The boat as its model is built. */
export const BOAT: BoatSettings = {
  boat: {
    model: 'onboarding:boat',
    deck: 0.375,
    seat: 0.625,
    draft: 0.22,
    length: 3.75,
    bowSeat: 0.78,
    rowSeat: -0.34,
    foredeck: 1.34,
    foredeckHeight: 0.75,
  },
  rail: { along: 1.09, height: 0.8, apart: 0.17 },
  oars: {
    model: 'onboarding:oar',
    apart: 0.78,
    height: 0.8,
    along: -0.53,
    blade: 1.6,
    restYaw: 0.5,
    restPitch: 0.12,
    inboard: 0.42,
    reach: 0.06,
    sweep: 0.7,
    take: 5,
    dip: 0.5,
    lift: -0.1,
    feather: 8,
    splash: 0.18,
  },
  hips: { osya: 0.36 },
  bob: 0.05,
  roll: 0.035,
  wakeSpacing: 0.55,
  wakeFullSpeed: 2.5,
  wakeEvery: 0.22,
}

/** `osya`: who rows; `name`: what the boat is called in the scene. */
export function setupBoat(api: PluginApi, cfg: BoatSettings, osya: () => Entity | undefined, name: string) {
  const T = api.render.three
  const boat = api.render.add(new T.Group())
  boat.name = name
  boat.visible = false
  let hull: Obj | null = null
  interface Oar {
    oar: Obj
    side: number
    lock: Spot
    aim: OarAim
    /** How much of it is in Ося's hand (0 let go … 1 held). */
    held: number
    wet: boolean
    arm: Obj | null
    /** Where her hand is to be: on the grip. */
    grip: HandSpot
    /** Where the hand was along the boat a frame ago, and the blade's tilt for the stroke (down on the pull). */
    handZ: number
    stroke: number
  }
  const oars: Oar[] = []
  const at = new T.Vector3()
  const blade: Spot = { x: 0, y: 0, z: 0 }
  let armsOf: Obj | null = null
  /**
   * The oars lie in their rowlocks and go as Ося's back does: her shoulders take the grips to and fro, and the blades
   * go the other way — into the water as she pulls, out of it as she reaches. Her arms are short, so her hands follow
   * the grips, not the grips her hands. Let go, the oars trail.
   */
  const pull = (dt: number, rowing: boolean, level: number) => {
    const view = (osya()?.view as Obj | undefined) ?? null
    // (her body may still be loading when she is first seen: looked for until it is there)
    if (view !== armsOf || (view && !oars[0]?.arm)) {
      armsOf = view
      for (const o of oars) o.arm = view?.getObjectByName(o.side > 0 ? 'upper_armR' : 'upper_armL') ?? null
    }
    boat.updateWorldMatrix(true, false)
    const k = Math.min(1, cfg.oars.take * dt)
    for (const o of oars) {
      const holds = rowing && !!o.arm
      o.held += ((holds ? 1 : 0) - o.held) * k
      let yaw = o.side * cfg.oars.restYaw
      let pitch = cfg.oars.restPitch
      if (o.arm && o.held > 0.001) {
        // where the hand is to be along the boat, from where she sits (she faces the stern): the boat and she are
        // drawn a frame apart, which must not show in the oars
        const along = cfg.boat.rowSeat - view!.worldToLocal(o.arm.getWorldPosition(at)).z - cfg.oars.reach
        yaw += (oarSwing(o.lock.z, along, o.side, cfg.oars.inboard, cfg.oars.sweep) - yaw) * o.held
        // the hands coming back to her (towards the bow) pull: the blades go down; going out again, they clear the water
        const pulls = along > o.handZ
        if (along !== o.handZ) o.stroke += ((pulls ? -cfg.oars.dip : cfg.oars.lift) - o.stroke) * Math.min(1, cfg.oars.feather * dt)
        o.handZ = along
        pitch += (o.stroke - pitch) * o.held
      }
      o.aim.yaw = yaw
      o.aim.pitch = pitch
      o.oar.rotation.set(0, yaw, o.side * pitch, 'YZX')
      // a blade going into the sea: a little splash, and the stroke is heard
      oarPoint(o.lock, o.aim, o.side, cfg.oars.blade, blade)
      const wet = boat.localToWorld(at.set(blade.x, blade.y, blade.z)).y < level
      if (wet && !o.wet && rowing) {
        api.fx.burst('core:splash', { x: at.x, y: level, z: at.z }, { amount: cfg.oars.splash, scale: 0.45 })
        if (o.side > 0) api.audio.play('onboarding:oar', { at: { x: at.x, z: at.z } })
      }
      o.wet = wet
      holdAt(o)
    }
    const [right, left] = oars
    const hands = view && api.render.models.skinned(view)
    if (right && left) hands?.hands(rowing ? left.grip : null, rowing ? right.grip : null)
  }
  /** The grip of an oar as it lies now, in the world; the handle runs on inboard, past her thumb. */
  const holdAt = ({ lock, aim, side, grip }: Oar) => {
    const { inboard } = cfg.oars
    oarPoint(lock, aim, side, -inboard, blade)
    boat.localToWorld(at.set(blade.x, blade.y, blade.z))
    grip.x = at.x
    grip.y = at.y
    grip.z = at.z
    oarPoint(lock, aim, side, -inboard - 1, blade)
    boat.localToWorld(at.set(blade.x, blade.y, blade.z))
    grip.dx = at.x - grip.x
    grip.dy = at.y - grip.y
    grip.dz = at.z - grip.z
  }
  const showBoat = (on: boolean) => {
    if (on && !hull) {
      hull = api.render.models.voxel(cfg.boat.model, { shadow: true })
      boat.add(hull)
      // Ося's oars, in the rowlocks ahead of her (she faces the stern)
      const c = cfg.oars
      for (const side of [1, -1]) {
        const oar = new T.Group()
        oar.position.set(side * c.apart, c.height, c.along)
        const model = api.render.models.voxel(c.model, { shadow: true })
        if (side < 0) model.rotation.y = Math.PI
        oar.add(model)
        boat.add(oar)
        oars.push({
          oar,
          side,
          lock: { x: side * c.apart, y: c.height, z: c.along },
          aim: { yaw: 0, pitch: 0 },
          held: 0,
          wet: false,
          arm: null,
          grip: { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0 },
          handZ: 0,
          stroke: c.restPitch,
        })
      }
    }
    boat.visible = on
    if (!on) trail.reset()
  }
  /** Where the boat is drawn: the ride's or the departure's pose, waves on top. */
  const pose: BoatPose = { x: 0, z: 0, heading: 0 }
  let waveTime = 0
  const placeBoat = (p: BoatPose, level: number) => {
    boat.position.set(p.x, level - cfg.boat.draft + Math.sin(waveTime * 1.7) * cfg.bob, p.z)
    boat.rotation.set(Math.sin(waveTime * 1.3) * cfg.roll * 0.5, p.heading, Math.sin(waveTime * 1.1) * cfg.roll)
  }
  /** A spot on the boat (blocks along it from the middle, `up` over its bottom) in the world. */
  const onBoat = (p: BoatPose, along: number, up: number, level: number, out: Spot) => {
    out.x = p.x + Math.sin(p.heading) * along
    out.z = p.z + Math.cos(p.heading) * along
    out.y = level - cfg.boat.draft + up + Math.sin(waveTime * 1.7) * cfg.bob
    return out
  }
  const spot: Spot = { x: 0, y: 0, z: 0 }
  /** Keep someone on their seat in the boat (Ося faces the stern, as rowers do). */
  const carry = (e: Entity | undefined, p: BoatPose, along: number, hips: number, level: number, back = false) => {
    const t = e?.transform
    if (!t) return
    onBoat(p, along, cfg.boat.seat - hips, level, spot)
    t.x = spot.x
    t.y = spot.y
    t.z = spot.z
    t.rotY = back ? p.heading + Math.PI : p.heading
  }
  const carryOsya = (rower: Entity | undefined, p: BoatPose, level: number) => carry(rower, p, cfg.boat.rowSeat, cfg.hips.osya, level, true)
  const rail = [1, -1].map((side) => ({ side, x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0 }))
  /** Whoever sits in the bow holds on to the rail before them, with one hand or both (they wave with the other). */
  const holdRail = (e: Entity | undefined, left: boolean, right: boolean) => {
    const hands = e?.view && api.render.models.skinned(e.view)
    if (!hands) return
    boat.updateWorldMatrix(true, false)
    for (const spot of rail) {
      boat.localToWorld(at.set(spot.side * cfg.rail.apart, cfg.rail.height, cfg.rail.along))
      spot.x = at.x
      spot.y = at.y
      spot.z = at.z
      // (thumb to thumb)
      spot.dx = -spot.side * Math.cos(boat.rotation.y)
      spot.dy = 0
      spot.dz = spot.side * Math.sin(boat.rotation.y)
    }
    hands.hands(left ? rail[0]! : null, right ? rail[1]! : null)
  }
  const trail = boatWake((x, z, heading, speed) => {
    const half = cfg.boat.length / 2
    const strength = 0.85 * Math.min(1, speed / cfg.wakeFullSpeed)
    api.render.water.impulse?.(x - Math.sin(heading) * half, z - Math.cos(heading) * half, half, strength, heading)
  })
  let wake = 0
  const splashes = (p: BoatPose, level: number, dt: number, moving: boolean) => {
    if (!moving) return trail.reset()
    trail.advance(p, dt, cfg.wakeSpacing)
    if ((wake -= dt) <= 0) {
      wake = cfg.wakeEvery
      const back = -cfg.boat.length / 2
      api.fx.burst('core:splash', { x: p.x + Math.sin(p.heading) * back, y: level, z: p.z + Math.cos(p.heading) * back }, { amount: 0.25, scale: 0.6 })
    }
  }
  return {
    group: boat,
    pose,
    spot,
    showBoat,
    placeBoat,
    onBoat,
    carry,
    carryOsya,
    holdRail,
    splashes,
    pull,
    /** The waves start over (the ride begins). */
    calm: () => void (waveTime = 0),
    /** The waves go on. */
    roll: (dt: number) => void (waveTime += dt),
  }
}
