/**
 * Efim comes home: Ося rows him up the beam of the lighthouse to the cape, and he walks to its door. The scene says when
 * (`sail`, `land`); there may be no sea for a boat at the cape, then he only walks up.
 */
import type { Entity, PluginApi } from '@sdk'
import { BOAT, setupBoat } from '@shared/boat'
import { disembarkAt, type Disembark, type Step } from '@shared/boatAshore'
import { boatAt } from '@shared/boatRide'
import { stroll } from '@shared/stroll'
import type { Cfg } from './config'
import { seaLevel, type Places } from './gather'
import type { Berth } from './nightPlaces'

type Phase = 'away' | 'ride' | 'moored' | 'ashore' | 'walk' | 'there'
interface Voyage {
  phase: Phase
  /** Seconds of the phase, and a tick ago. */
  t: number
  before: number
  places: Places
  level: number
  efim: Entity
  osya: Entity | undefined
  out: Disembark
  v: number
  /** He is awaited ashore: the rest of the way goes quicker, and he gets out as they are there. */
  awaited: boolean
  way: Array<{ x: number; z: number }>
}

const GLOW = '#ffd58a'

export function setupFerry(api: PluginApi, cfg: Cfg['night']) {
  const T = api.render.three
  let now: Voyage | null = null
  let boat: ReturnType<typeof setupBoat> | null = null
  const glow = new T.Color(GLOW)
  const step: Step = { x: 0, y: 0, z: 0, walking: false, done: false }
  const pose = (e: Entity | undefined, what: 'seated' | 'rowing' | 'seatedWave' | null) => {
    if (e && api.entities.has(e)) api.services.find('characters:pose')?.set(e, what)
  }
  const seen = (e: Entity | undefined, on: boolean) => {
    if (!e || !api.entities.has(e)) return
    if (on) api.render.views.offset(e, null)
    else api.render.views.offset(e, 0, 0, 0, 0, 1, 0)
  }
  const theBoat = () => {
    return (boat ??= setupBoat(api, BOAT, () => now?.osya, 'lighthouse:boat'))
  }
  const go = (phase: Phase) => {
    if (!now) return
    now.phase = phase
    now.t = now.before = 0
  }
  /** He is ashore: on foot from here. */
  const onFoot = (v: Voyage) => {
    pose(v.efim, null)
    go('walk')
  }

  /** Over the bow and onto the shore: the boat is at its place. */
  const alight = (v: Voyage, b: NonNullable<typeof boat>, berth: Berth) => {
    boatAt(berth.ride, 1, b.pose)
    const { x, z } = berth.shore
    const at = { x: x + 0.5, y: api.walk.floorAt(x + 0.5, z + 0.5), z: z + 0.5 }
    const spot = (along: number, up: number) => ({ ...b.onBoat(b.pose, along, up, v.level, b.spot) })
    const { bowSeat, foredeck, seat, deck, foredeckHeight } = BOAT.boat
    v.out.seat = spot(bowSeat, seat - cfg.boat.hips)
    v.out.way = [spot(bowSeat + (foredeck - bowSeat) * 0.4, deck), spot(foredeck, foredeckHeight), at]
    pose(v.efim, null)
    b.holdRail(v.efim, false, false)
    pose(v.osya, 'seated')
    go('ashore')
  }

  api.systems.add({
    id: 'ferry',
    phase: 'update',
    run: ({ dt }) => {
      const v = now
      // (the scene stands still behind a window)
      if (!v || api.ui.modalOpen.value) return
      const b = boat
      v.before = v.t
      v.t += dt * (v.phase === 'ride' && v.awaited ? cfg.boat.hurry : 1)
      const berth = v.places.berth
      if (b && berth && (v.phase === 'ride' || v.phase === 'moored')) {
        v.t = v.phase === 'ride' ? Math.min(cfg.boat.seconds, v.t) : 0
        boatAt(berth.ride, v.phase === 'ride' ? v.t / cfg.boat.seconds : 1, b.pose)
        b.carry(v.efim, b.pose, BOAT.boat.bowSeat, cfg.boat.hips, v.level)
        b.carryOsya(v.osya, b.pose, v.level)
        if (v.phase === 'ride' && v.t >= cfg.boat.seconds) {
          api.audio.play('onboarding:bell')
          pose(v.osya, 'seated')
          pose(v.efim, 'seated')
          if (v.awaited) alight(v, b, berth)
          else go('moored')
        } else if (v.phase === 'ride' && v.before / cfg.boat.seconds < cfg.boat.waves && v.t / cfg.boat.seconds >= cfg.boat.waves) pose(v.efim, 'seatedWave')
        return
      }
      const t = v.efim.transform
      if (!t) return
      if (b && berth) b.carryOsya(v.osya, b.pose, v.level)
      if (v.phase === 'ashore') {
        disembarkAt(v.out, v.t, step)
        t.x = step.x
        t.y = step.y
        t.z = step.z
        if (v.efim.biped) v.efim.biped.speed = step.walking ? 1 : 0
        if (step.done) onFoot(v)
      } else if (v.phase === 'walk') {
        v.v = stroll(t, v.way, v.v, cfg.walk, dt)
        t.y += (api.walk.floorAt(t.x, t.z) - t.y) * Math.min(1, dt * cfg.walk.climb)
        if (v.efim.biped) v.efim.biped.speed = v.way.length ? v.v / cfg.walk.stride : 0
        if (!v.way.length) go('there')
      }
    },
  })
  api.systems.add({
    id: 'ferryDraw',
    phase: 'frame',
    run: ({ dt, alpha }) => {
      const v = now
      const b = boat
      const berth = v?.places.berth
      if (!v || !b || !berth || !b.group.visible) return
      const still = api.ui.modalOpen.value
      const riding = v.phase === 'ride'
      if (!still) b.roll(dt)
      boatAt(berth.ride, riding ? (v.before + (v.t - v.before) * alpha) / cfg.boat.seconds : 1, b.pose)
      b.placeBoat(b.pose, v.level)
      if (!still) {
        b.splashes(b.pose, v.level, dt, riding && v.t < cfg.boat.seconds * 0.97)
        b.pull(dt, riding && v.t < cfg.boat.seconds * 0.93, v.level)
        // (the right hand waves)
        if (riding || v.phase === 'moored') b.holdRail(v.efim, true, !riding || v.t < cfg.boat.seconds * cfg.boat.waves)
      }
      // the lantern on its stern is lit: on the dark water one sees it first
      b.onBoat(b.pose, 0.25 - cfg.boat.half, cfg.boat.lampUp, v.level, b.spot)
      api.render.lights.add(b.spot.x, b.spot.y, b.spot.z, glow, cfg.boat.lamp, cfg.boat.lampReach)
    },
  })

  return {
    /** Out at sea and not seen yet, with those who are in the boat. */
    ready(places: Places, efim: Entity, osya: Entity | undefined): void {
      const { berth, way } = places
      now = {
        phase: 'away',
        t: 0,
        before: 0,
        places,
        level: berth ? seaLevel(api, berth.shore) : 0,
        efim,
        osya: berth ? osya : undefined,
        out: { seat: { x: 0, y: 0, z: 0 }, way: [step, step, step], ...cfg.boat.ashore },
        v: 0,
        awaited: false,
        way: way.map((c) => ({ x: c.x, z: c.z })),
      }
      const start = berth?.ride.from ?? (way[0] ? { x: way[0].x + 0.5, z: way[0].z + 0.5 } : null)
      for (const e of [efim, osya]) if (e?.transform && start) Object.assign(e.transform, { x: start.x, z: start.z, y: api.walk.floorAt(start.x, start.z) })
      seen(efim, false)
      seen(osya, false)
    },
    /** The boat comes in. */
    sail(): void {
      if (!now) return
      api.audio.play('onboarding:bell')
      if (!now.places.berth) return
      const b = theBoat()
      boatAt(now.places.berth.ride, 0, b.pose)
      b.calm()
      b.showBoat(true)
      b.placeBoat(b.pose, now.level)
      seen(now.efim, true)
      seen(now.osya, true)
      pose(now.efim, 'seated')
      pose(now.osya, 'rowing')
      go('ride')
    },
    /** Out of the boat, once it is there, and up to the door. */
    land(): void {
      const v = now
      if (!v) return
      const berth = v.places.berth
      seen(v.efim, true)
      if (!berth || !boat) return onFoot(v)
      if (v.phase === 'ride') v.awaited = true
      else alight(v, boat, berth)
    },
    /** He stands at the door. */
    there: () => now?.phase === 'there',
    /** Where to look: the boat on its way, or he himself. */
    subject: (out: { x: number; y: number; z: number }): boolean => {
      if (!now || now.phase === 'away') return false
      const at = (now.phase === 'ride' || now.phase === 'moored') && boat ? boat.group.position : now.efim.transform
      if (!at) return false
      out.x = at.x
      out.y = at.y
      out.z = at.z
      return true
    },
    /** No boat, and nobody in it. */
    over(): void {
      if (now) for (const e of [now.efim, now.osya]) pose(e, null)
      boat?.showBoat(false)
      now = null
    },
  }
}
