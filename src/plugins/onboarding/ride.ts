/**
 * The way in: Ося rows the newcomer to the pier (the camera rides along), they step ashore, and the boat
 * lies there until it sails away.
 */
import { signal, t as tr, type CameraShot, type Entity, type PluginApi } from '@sdk'
import type { setupBoat } from '@shared/boat'
import { disembarkAt, type Disembark, type Step } from '@shared/boatAshore'
import { boatAt, departAt, quarterFacing, shotAt, type Ride, type ShotPose } from '@shared/boatRide'
import type { OnboardingConfig } from './config'
import { pierPoint, type Landing } from './landing'
import type { Saved } from './state'

/** What the ride is doing right now. */
interface RideState {
  phase: 'ride' | 'ashore'
  t: number
  /** Ride time at the start of this tick (the boat is drawn between the two). */
  prevT: number
  ride: Ride
  level: number
  /** The way out of the boat (filled in as it touches the pier). */
  out: Disembark
  unlock: () => void
}

interface Deps {
  state: Saved
  player: () => Entity | undefined
  actor: (role: 'kapa' | 'osya') => Entity | undefined
  spawnOsya: (at: { x: number; y: number; z: number; rotY: number }) => Entity
  clearCast: () => void
  seaLevel: (l: Landing) => number
  boat: ReturnType<typeof setupBoat>
  /** Капа's welcome: the newcomer is ashore (or there is no pier to come to). */
  welcome: () => void
}

export function setupRide(api: PluginApi, cfg: OnboardingConfig, d: Deps) {
  const T = api.render.three
  const cam = api.render.camera
  /** The ride's own shot of the boat coming in. */
  let view: CameraShot | null = null
  const { state, player, actor, spawnOsya, clearCast, seaLevel, welcome } = d
  const { group: boat, pose, spot, showBoat, placeBoat, onBoat, carry, carryOsya, holdRail, splashes, pull } = d.boat
  const visitors = () => api.services.get('visitors:people')
  /** How high the player's hips are as they sit: a duck's legs are shorter than a boy's, and nobody is to sink into the bench. */
  const hipsOf = (p: Entity | undefined) => (p?.view && api.render.models.skinned(p.view)?.seat) || cfg.hips.player
  const sit = (e: Entity | undefined, pose: 'seated' | 'rowing' | 'seatedWave' | null) => {
    if (e) api.services.get('characters:pose').set(e, pose)
  }
  /** The sea's surface at the pier (the boat lying there between ride and departure). */
  let seaLevelCache = 0
  const step: Step = { x: 0, y: 0, z: 0, walking: false, done: false }
  let ride: RideState | null = null
  const title = signal<string | null>(null)
  const riding = signal(false)
  const shot: ShotPose = { yaw: 0, pitch: 0, zoom: 1, focus: 1 }
  const look = new T.Vector3()
  const land = new T.Vector3()

  /**
   * Back to the island's usual view (quarter 0: rooms face it with their door) once the ride, which
   * turned the camera towards the sea, is over — else the shop is first seen from behind its counter.
   */
  const homeView = () => cam.face(0)

  const startArrival = () => {
    const p = player()
    if (!p?.transform || ride) return
    clearCast()
    const l = state.landing
    if (!l) return void welcome() // no beach for a pier: meet right where the player is
    const level = (seaLevelCache = seaLevel(l))
    const dock = pierPoint(l, l.length + cfg.boat.length / 2 + 0.05)
    const from = pierPoint(l, l.length + cfg.boat.length / 2 + cfg.approach)
    const r: Ride = { from, to: dock, sway: cfg.sway }
    const deckY = api.world.surfaceY(l.x, l.z)
    const tip = pierPoint(l, l.length - 0.5)
    ride = {
      phase: 'ride',
      t: 0,
      prevT: 0,
      ride: r,
      level,
      out: {
        seat: { x: 0, y: 0, z: 0 },
        way: [
          { x: 0, y: 0, z: 0 },
          { x: 0, y: 0, z: 0 },
          { x: tip.x, y: deckY, z: tip.z },
        ],
        ...cfg.ashore,
      },
      unlock: api.control.hold('onboarding:ride', { freeze: true, hideHud: true }),
    }
    // the camera: the view at the end looks the way the boat comes in (the usual one comes back after the welcome)
    boatAt(r, 1, pose)
    cam.face(quarterFacing(pose.heading))
    boatAt(r, 0, pose)
    d.boat.calm()
    showBoat(true)
    placeBoat(pose, level)
    carry(p, pose, cfg.boat.bowSeat, hipsOf(p), level)
    sit(p, 'seated')
    const osya = spawnOsya({ x: pose.x, y: level, z: pose.z, rotY: pose.heading })
    carryOsya(osya, pose, level)
    sit(osya, 'rowing')
    const kapaAt = pierPoint(l, -0.35)
    visitors().put('kapa', { x: kapaAt.x, y: deckY, z: kapaAt.z, rotY: Math.atan2(l.dx, l.dz) }, { stay: true })
    waveIn = 0
    waves = false
    cam.jumpTo(pose.x, level, pose.z)
    land.set(pierPoint(l, 0).x, deckY, pierPoint(l, 0).z)
    view = cam.shot(0.01, { clip: 200 })
    shotFor(0)
    riding.value = true
  }

  /** The camera at time `u` of the ride. */
  const shotFor = (u: number) => {
    shotAt(cfg.shot, u, shot)
    const focus = api.engineConfig.camera.focusHeight
    look.set(boat.position.x, boat.position.y + focus, boat.position.z)
    look.lerp(land, 1 - Math.min(1, Math.max(0, shot.focus)))
    // the end: onto where the camera follows the player anyway — handing it back is invisible
    const s = Math.min(1, Math.max(0, (u - cfg.settleFrom) / (1 - cfg.settleFrom)))
    look.lerp(cam.target, s * s * (3 - 2 * s))
    if (!view) return
    view.target.copy(look)
    view.yaw = cam.targetYaw + shot.yaw
    view.pitch = api.engineConfig.camera.pitch + shot.pitch
    view.zoom = api.engineConfig.camera.zoom * shot.zoom
  }

  const skipRide = () => {
    if (ride?.phase === 'ride') ride.prevT = ride.t = cfg.rideSeconds
  }

  const docked = () => {
    if (!ride) return
    const p = player()
    api.audio.play('onboarding:bell')
    view?.end(0.35)
    view = null
    riding.value = false
    title.value = null
    ride.phase = 'ashore'
    ride.t = 0
    // the way out: up from the seat, onto the foredeck, over onto the pier
    boatAt(ride.ride, 1, pose)
    const o = ride.out
    onBoat(pose, cfg.boat.bowSeat, cfg.boat.seat - hipsOf(p), ride.level, o.seat)
    onBoat(pose, cfg.boat.bowSeat + (cfg.boat.foredeck - cfg.boat.bowSeat) * 0.4, cfg.boat.deck, ride.level, o.way[0])
    onBoat(pose, cfg.boat.foredeck, cfg.boat.foredeckHeight, ride.level, o.way[1])
    sit(p, null)
    holdRail(p, false, false)
    sit(actor('osya'), 'seated')
  }

  const ashore = () => {
    if (!ride) return
    ride.unlock()
    ride = null
    sit(player(), null)
    api.audio.play('core:step_wood')
    if (state.stage === 'arrive') void welcome() // (not when all of it was skipped on the way)
  }

  /** The newcomer on the way in: looks round at the sea, then waves to Капа, who waves back. */
  let waveIn = 0
  let waves = false
  const aboard = (p: Entity | undefined, u: number, dt: number) => {
    if (!p?.transform) return
    if (u < cfg.waveFrom) {
      const calm = Math.min(1, (cfg.waveFrom - u) / 0.1)
      p.transform.rotY += Math.sin((u / cfg.waveFrom) * cfg.lookTurns * Math.PI * 2) * cfg.lookRound * calm
      return
    }
    if ((waveIn -= dt) > 0) {
      if (waveIn >= cfg.waveEvery - cfg.waveSeconds) return
      waves = false
      return sit(p, 'seated')
    }
    waveIn = cfg.waveEvery
    waves = true
    sit(p, 'seatedWave')
    const kapa = actor('kapa')
    if (kapa?.biped) kapa.biped.action = { name: u > 0.9 ? 'cheer' : 'wave', t: 0 }
  }

  api.systems.add({
    id: 'ride',
    phase: 'update',
    run: ({ dt }) => {
      const r = ride
      if (!r) return
      const p = player()
      const osya = actor('osya')
      if (r.phase === 'ride') {
        // (it lies where it is while nobody can see it: the veil is still closed, the title is up)
        const sails = !api.ui.modalOpen.value
        r.prevT = r.t
        if (sails) r.t = Math.min(cfg.rideSeconds, r.t + dt)
        const u = r.t / cfg.rideSeconds
        boatAt(r.ride, u, pose)
        carry(p, pose, cfg.boat.bowSeat, hipsOf(p), r.level)
        carryOsya(osya, pose, r.level)
        if (p?.biped) p.biped.speed = 0
        if (sails) aboard(p, u, dt)
        const showTitle = u >= cfg.titleFrom && u < cfg.titleTo
        if (showTitle !== (title.value !== null)) title.value = showTitle ? api.session.name || tr('Остров') : null
        if (r.t >= cfg.rideSeconds) docked()
        return
      }
      // out of the boat: up from the seat, along it and over onto the pier's end
      r.t += dt
      disembarkAt(r.out, r.t, step)
      const t = p?.transform
      if (t) {
        t.x = step.x
        t.y = step.y
        t.z = step.z
        t.rotY = pose.heading
      }
      if (p?.biped) p.biped.speed = step.walking ? 1 : 0
      carryOsya(osya, pose, r.level)
      if (step.done) ashore()
    },
  })

  // the boat is drawn every frame between the last two ticks of the ride (like the entities on it)
  let leaving: { t: number; ride: Ride; level: number } | null = null
  api.systems.add({
    id: 'boat',
    phase: 'frame',
    run: ({ dt, alpha }) => {
      if (!boat.visible) return
      d.boat.roll(dt)
      if (ride) {
        const u = (ride.phase === 'ride' ? ride.prevT + (ride.t - ride.prevT) * alpha : cfg.rideSeconds) / cfg.rideSeconds
        boatAt(ride.ride, u, pose)
        placeBoat(pose, ride.level)
        splashes(pose, ride.level, dt, ride.phase === 'ride' && u < 0.97)
        pull(dt, ride.phase === 'ride' && u < cfg.shipOars, ride.level)
        if (ride.phase === 'ride') {
          holdRail(player(), true, !waves)
          shotFor(u)
        }
        return
      }
      if (leaving) {
        leaving.t += dt
        const u = leaving.t / cfg.departSeconds
        departAt(leaving.ride, u, cfg.departTurn, pose)
        placeBoat(pose, leaving.level)
        const osya = actor('osya')
        carryOsya(osya, pose, leaving.level)
        splashes(pose, leaving.level, dt, u > cfg.departTurn)
        pull(dt, true, leaving.level)
        if (u >= 1) {
          leaving = null
          showBoat(false)
          if (osya) api.entities.despawn(osya)
        }
        return
      }
      // lying at the pier (Ося rocks with it; she may turn to talk)
      placeBoat(pose, seaLevelCache)
      const osya = actor('osya')?.transform
      if (osya) osya.y = onBoat(pose, cfg.boat.rowSeat, cfg.boat.seat - cfg.hips.osya, seaLevelCache, spot).y
      pull(dt, false, seaLevelCache)
    },
  })

  const sailAway = () => {
    const l = state.landing
    if (!l || !boat.visible) return
    const from = pierPoint(l, l.length + cfg.boat.length / 2 + 0.05)
    sit(actor('osya'), 'rowing')
    leaving = { t: 0, ride: { from, to: pierPoint(l, l.length + cfg.boat.length / 2 + cfg.approach), sway: 0 }, level: seaLevel(l) }
  }
  return {
    title,
    riding,
    startArrival,
    skipRide,
    sailAway,
    homeView,
    /** The sea's level by the pier, for the boat lying there. */
    lieAt: (level: number) => void (seaLevelCache = level),
    /** On the way in, or stepping ashore. */
    underWay: () => ride !== null,
    /** The boat is sailing away. */
    leaving: () => leaving !== null,
    dispose: () => {
      ride?.unlock()
      view?.end(0.1)
      view = null
    },
  }
}
