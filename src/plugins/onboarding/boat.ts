/** Ося's boat: its hull and oars in the scene, where it lies on the waves, who sits where in it. */
import type { Entity, PluginApi } from '@sdk'
import { boatWake, type BoatPose } from './arrival'
import { oarPoint, oarSwing, type OarAim, type Spot } from './ashore'
import type { OnboardingConfig } from './config'

type Obj = InstanceType<PluginApi['render']['three']['Object3D']>

export function setupBoat(api: PluginApi, cfg: OnboardingConfig, actor: (role: 'kapa' | 'osya') => Entity | undefined) {
  const T = api.render.three
  const boat = api.render.add(new T.Group())
  boat.name = 'onboarding:boat'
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
    hand: Obj | null
    /** Where the hand was along the boat a frame ago, and the blade's tilt for the stroke (down on the pull). */
    handZ: number
    stroke: number
  }
  const oars: Oar[] = []
  const hand = new T.Vector3()
  const blade: Spot = { x: 0, y: 0, z: 0 }
  let handsOf: Obj | null = null
  /**
   * The oars lie in their rowlocks with the grips in Ося's hands: wherever her arms put them, the blades
   * go the other way — into the water as she pulls, out of it as she reaches. Let go, they trail.
   */
  const pull = (dt: number, rowing: boolean, level: number) => {
    const view = (actor('osya')?.view as Obj | undefined) ?? null
    // (her body may still be loading when she is first seen: looked for until it is there)
    if (view !== handsOf || (view && !oars[0]?.hand)) {
      handsOf = view
      for (const o of oars) o.hand = view?.getObjectByName(o.side > 0 ? 'handR' : 'handL') ?? null
    }
    boat.updateWorldMatrix(true, false)
    const k = Math.min(1, cfg.oars.take * dt)
    for (const o of oars) {
      const holds = rowing && !!o.hand
      o.held += ((holds ? 1 : 0) - o.held) * k
      let yaw = o.side * cfg.oars.restYaw
      let pitch = cfg.oars.restPitch
      if (o.hand && o.held > 0.001) {
        // where the hand is along the boat, from where she sits (she faces the stern): the boat and she are
        // drawn a frame apart, which must not show in the oars
        const along = cfg.boat.rowSeat - view!.worldToLocal(o.hand.getWorldPosition(hand)).z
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
      const wet = boat.localToWorld(hand.set(blade.x, blade.y, blade.z)).y < level
      if (wet && !o.wet && rowing) {
        api.fx.burst('core:splash', { x: hand.x, y: level, z: hand.z }, { amount: cfg.oars.splash, scale: 0.45 })
        if (o.side > 0) api.audio.play('onboarding:oar', { at: { x: hand.x, z: hand.z } })
      }
      o.wet = wet
    }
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
          hand: null,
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
  const carryOsya = (osya: Entity | undefined, p: BoatPose, level: number) => carry(osya, p, cfg.boat.rowSeat, cfg.hips.osya, level, true)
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
    splashes,
    pull,
    /** The waves start over (the ride begins). */
    calm: () => void (waveTime = 0),
    /** The waves go on. */
    roll: (dt: number) => void (waveTime += dt),
  }
}
