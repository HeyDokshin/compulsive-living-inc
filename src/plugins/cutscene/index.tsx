/**
 * Conversations as little scenes: when a dialogue opens, the camera glides down from the island view
 * to a low close-up of the two characters, the player steps up and both turn to each other, black
 * bars slide in, and the faces come alive — the one speaking moves their lips and shows what the
 * line says, the other reacts. It is one still shot with the two of them in it; it moves only to
 * take in someone else who joins. Everything in front of them is cut away.
 *
 * Plugins mark their dialogue windows with `cutscene:talk.conversation(windowId, () => who)` and
 * report lines and typing (`line`, `typing`); the rest happens here. The player can turn the
 * close-ups off in the settings; faces still play then.
 */
import { definePlugin, signal, z, type CameraShot, type Entity, type PluginApi, type Services } from '@sdk'
import type { Place } from '@shared/place'
import { shotFor, standOff, type Shot, type ShotInput } from './shot'
import { setupVisits } from './visit'

type Obj = InstanceType<PluginApi['render']['three']['Object3D']>
/** A character: an entity, or a rig object a plugin placed itself (the shopkeeper). */
type Target = Entity | Obj
type Expression = NonNullable<ReturnType<Services['faces:control']['ofLine']>>

export interface Cutscene {
  /**
   * While window `windowId` is open, it is a conversation with `who()` (an entity or a rig object). `frame`: whoever
   * knows the place sets the shot (over the usual one, which comes filled in; `aspect`: the screen's width / height).
   */
  conversation(windowId: string, who: () => Target | null | undefined, frame?: (shot: Shot, aspect: number) => void): void
  /** Start a conversation by hand (it ends with `end`); during one, turn to someone else (the camera moves, no cut). */
  begin(who: Target): void
  /** A line they say: their face shows what it says (a leading `[joy]` tag wins). */
  line(text: string): void
  /** Their line is being typed: lips move. */
  typing(on: boolean): void
  end(): void
  /**
   * Look at this place while it is spoken of: both turn to it, the one speaking points, and the camera goes there; from
   * one place straight to the next, with null back to the two. Without close-ups they only look that way.
   */
  show(place: Place | null): void
  /** The camera is at such a place, or on its way there or back. */
  readonly away: boolean
  readonly active: boolean
  /** How far apart (blocks, across the ground) the player and whom they talk to stand; null outside a conversation. */
  readonly gap: number | null
  /**
   * "Cheating to the camera": an angle someone faces in the scene (rotY) turned part of the way
   * towards the camera, so faces read on screen while they still look at each other.
   */
  cheat(rotY: number): number
}

declare module '@sdk' {
  interface Services {
    'cutscene:talk': Cutscene
  }
}

const OPTION = 'cutscene:closeups'

const Config = z.object({
  /** Seconds to glide into the close-up and back out. */
  blendIn: z.number().min(0.05).max(4).default(0.9).meta({ label: 'blend in (s)', step: 0.05 }),
  blendOut: z.number().min(0.05).max(4).default(0.7).meta({ label: 'blend out (s)', step: 0.05 }),
  /** Zoom of the close-up (the usual view is 1…6). */
  zoom: z.number().min(1).max(20).default(5.6).meta({ step: 0.1 }),
  /** The two fit when they stand this far apart (blocks); farther apart, the shot widens. */
  fit: z.number().min(0.5).max(8).default(1.8).meta({ step: 0.1 }),
  /** Camera height in degrees above the ground (the island view is higher). */
  pitch: z.number().min(2).max(60).default(15).meta({ step: 1 }),
  /** The screen shape (width / height) the two-shot is composed for: on a narrower one (a phone upright) it widens. */
  aspect: z.number().min(0.3).max(3).default(1.3).meta({ step: 0.05 }),
  /** Height of the faces above the feet (blocks). */
  eyeHeight: z.number().min(0).max(3).default(0.95).meta({ step: 0.05 }),
  /** Everything nearer to the camera than this many blocks in front of the focus is cut away… */
  clip: z.number().min(0.5).max(30).default(8.5).meta({ step: 0.1 }),
  /** …but never the two talking: the cut stays this far in front of the nearer one (blocks). */
  clipMargin: z.number().min(0.2).max(4).default(0.9).meta({ label: 'clip margin', step: 0.05 }),
  /** How quickly the shot goes over to someone else who joins (1/s). */
  follow: z.number().min(0.5).max(20).default(2.6).meta({ step: 0.1 }),
  /** The player steps up (or back) to this distance from whom they talk to (blocks)… */
  talkDistance: z.number().min(0.6).max(4).default(1.35).meta({ label: 'talk distance', step: 0.05 }),
  /** …at this pace (blocks/s), only over level ground where the whole of them fits (`footprint`: the
   * walker's half width, blocks) — a counter between stops them. */
  stepSpeed: z.number().min(0.2).max(6).default(1.6).meta({ label: 'step speed', step: 0.1 }),
  /** The pace their legs are made for (blocks/s at `biped.speed` 1). */
  stepPace: z.number().min(0.5).max(8).default(2.4).meta({ label: 'step pace', step: 0.1 }),
  footprint: z.number().min(0.05).max(0.49).default(0.3).meta({ step: 0.01 }),
  /** How quickly both turn to face each other (1/s). */
  turnSpeed: z.number().min(0.5).max(30).default(8).meta({ label: 'turn speed', step: 0.5 }),
  /** Degrees both turn from each other towards the camera ("cheating"), so their faces show. */
  cheat: z.number().min(0).max(60).default(28).meta({ step: 1 }),
  /** Seconds a line's expression stays on the speaker's face. */
  lineSeconds: z.number().min(0.5).max(20).default(4).meta({ step: 0.1 }),
  /** How often someone speaking moves their hands or head with a line (0…1). */
  gestures: z.number().min(0).max(1).default(0.75).meta({ step: 0.05 }),
  /** How often the player answers a line with a nod or a gesture (0…1). */
  answers: z.number().min(0).max(1).default(0.55).meta({ step: 0.05 }),
  /** They point at a place they speak of for so long before the camera goes there (s). */
  pointFor: z.number().min(0).max(5).default(0.7).meta({ label: 'points for (s)', step: 0.1 }),
  /** A place spoken of: from how high it is seen (degrees), how many times its size the picture shows, how many pixels
   * the words take at its foot, how fast the camera turns round it (degrees/s). */
  placePitch: z.number().min(5).max(70).default(24).meta({ label: 'place: pitch', step: 1 }),
  placeRoom: z.number().min(1).max(4).default(1.35).meta({ label: 'place: room round it', step: 0.05 }),
  placeWords: z.number().min(0).max(400).default(130).meta({ label: 'place: above the words (px)', step: 5 }),
  placeDrift: z.number().min(-10).max(10).default(1.4).meta({ label: 'place: turns (deg/s)', step: 0.1 }),
  /** The flight there: seconds at the least, more for each block, at the most; the zoom over a hundred blocks of way, and how much steeper it looks down. */
  flySeconds: z.number().min(0.1).max(6).default(1.2).meta({ label: 'flight (s)', step: 0.1 }),
  flyPerBlock: z.number().min(0).max(0.2).default(0.016).meta({ label: 'flight (s per block)', step: 0.002 }),
  flyMost: z.number().min(0.2).max(10).default(2.4).meta({ label: 'flight at most (s)', step: 0.1 }),
  flyZoom: z.number().min(0.3).max(6).default(0.7).meta({ label: 'flight: zoom', step: 0.05 }),
  flyPitch: z.number().min(0).max(60).default(18).meta({ label: 'flight: looks down', step: 1 }),
  /** Seconds back to the usual view when the scene is skipped with the camera away. */
  backOut: z.number().min(0.05).max(5).default(1.3).meta({ label: 'back from a place (s)', step: 0.05 }),
  /** Height of each black bar (share of the screen). */
  bars: z.number().min(0).max(0.25).default(0.085).meta({ step: 0.005 }),
})

/** How the player's face answers what they hear. */
const ECHO: Partial<Record<Expression, Expression>> = {
  joy: 'happy',
  love: 'shy',
  happy: 'happy',
  sad: 'worried',
  surprised: 'surprised',
  angry: 'worried',
  worried: 'worried',
}

/** What someone does with their body while saying something glad, or anything else. */
const GLAD = ['cheer', 'clap', 'wave', 'nod'] as const
const CALM = ['nod', 'nod', 'wave'] as const

export default definePlugin({
  id: 'cutscene',
  version: '0.1.0',
  description: 'Разговоры крупным планом: камера, полосы, повороты и мимика',
  optionalDependsOn: ['faces'],

  setup(api) {
    const cfg = api.config.define(Config)
    const T = api.render.three
    const cam = api.render.camera
    const faces = () => api.services.find('faces:control') ?? null
    const windows = new Map<string, () => Target | null | undefined>()
    const frames = new Map<string, (shot: Shot, aspect: number) => void>()
    const bars = signal(false)
    /** The HUD is aside while the close-up lasts. */
    let shot: (() => void) | null = null
    /** The close-up itself: the camera's shot, moved every frame. */
    let take: CameraShot | null = null

    api.registry('options').register({
      id: OPTION,
      order: 20,
      label: 'Разговоры крупным планом',
      hint: 'Камера опускается к собеседникам и стоит на месте, по краям — полосы как в кино.',
      choices: [
        [true, 'Да'],
        [false, 'Нет'],
      ],
      default: true,
    })
    const closeups = () => api.options.get(OPTION) !== false

    // --- the scene ---------------------------------------------------------------------------------
    let who: Target | null = null
    let window_: string | null = null
    const player = () => api.entities.player()
    const isObj = (t: Target): t is Obj => (t as Obj).isObject3D === true
    const pos = new T.Vector3()
    const gapAt = new T.Vector3()
    const posOf = (t: Target, out: typeof pos): boolean => {
      if (isObj(t)) {
        t.getWorldPosition(out)
        return true
      }
      const tr = t.transform
      if (!tr) return false
      out.set(tr.x, tr.y, tr.z)
      return true
    }

    const begin = (t: Target) => {
      const p = player()
      if (!p) return
      const was = who
      who = t
      framed = false
      stood = false
      const f = faces()
      if (was && was !== t) {
        f?.look(was, null)
        f?.talk(was, false)
      }
      f?.look(t, p)
      f?.look(p, t)
      if (was) return // already in a scene: the shot glides over to them
      flip = false
      startYaw = cam.viewYaw
      if (!closeups()) return
      // (the shot starts where the camera is now: no jump)
      take = cam.shot(cfg.blendIn, { clip: cfg.clip })
      bars.value = true
      shot = api.control.hold('cutscene:talk', { hideHud: true })
    }
    const end = () => {
      if (!who) return
      const f = faces()
      const p = player()
      f?.look(who, null)
      f?.talk(who, false)
      if (p) f?.look(p, null)
      who = null
      window_ = null
      take?.end(visits.away ? cfg.backOut : cfg.blendOut)
      visits.end()
      take = null
      bars.value = false
      shot = shot?.() ?? null
    }

    const visits = setupVisits(api, cfg, (x, y, z) => standsThere(x, y, z))
    const service: Cutscene = {
      conversation(id, fn, frame) {
        windows.set(id, fn)
        if (frame) frames.set(id, frame)
      },
      begin,
      end,
      line(text) {
        if (!who) return
        const f = faces()
        const expr = f?.ofLine(text)
        // body language for entities with a two-legged rig
        const e = isObj(who) ? null : (who as Entity)
        if (e?.biped && !e.biped.action) {
          if (expr === 'sad') e.biped.action = { name: 'sad', t: 0 }
          else if (Math.random() < cfg.gestures) {
            const moves = expr === 'joy' || expr === 'love' ? GLAD : CALM
            e.biped.action = { name: moves[Math.floor(Math.random() * moves.length)]!, t: 0 }
          }
        }
        // …and for a skinned one that a plugin placed itself
        if (isObj(who) && expr) {
          const moves = expr === 'joy' || expr === 'love' ? GLAD : CALM
          if (expr === 'sad') api.render.models.skinned(who)?.once('sad')
          else if (Math.random() < cfg.gestures) api.render.models.skinned(who)?.once(moves[Math.floor(Math.random() * moves.length)]!)
        }
        if (!f || !expr) return
        f.show(who, expr, cfg.lineSeconds)
        const echo = ECHO[expr]
        const p = player()
        if (echo && p) f.show(p, echo, cfg.lineSeconds * 0.6)
        // …and the player listens with their whole self: a nod, a wave back, a clap
        if (p?.biped && !p.biped.action && Math.random() < cfg.answers) {
          const moves = expr === 'joy' || expr === 'love' ? GLAD : CALM
          p.biped.action = { name: moves[Math.floor(Math.random() * moves.length)]!, t: 0 }
        }
      },
      typing(on) {
        if (who) faces()?.talk(who, on)
      },
      show(place) {
        visits.show(place, take)
        if (place && who && !isObj(who) && who.biped) who.biped.action = { name: 'point', t: 0 }
      },
      get away() {
        return visits.away
      },
      get active() {
        return who !== null
      },
      get gap() {
        const p = player()
        if (!who || !p || !posOf(who, gapAt)) return null
        return Math.hypot(gapAt.x - p.transform.x, gapAt.z - p.transform.z)
      },
      cheat(rotY) {
        if (!who || cam.shotWeight === 0) return rotY
        // the camera looks along -(sin yaw, cos yaw): facing it means rotY = viewYaw
        const toCam = (cam.viewYaw * Math.PI) / 180
        const d = Math.atan2(Math.sin(toCam - rotY), Math.cos(toCam - rotY))
        const most = (cfg.cheat * Math.PI) / 180
        return rotY + Math.max(-most, Math.min(most, d)) * cam.shotWeight
      },
    }
    api.services.provide('cutscene:talk', service)

    api.events.on('ui:opened', ({ id }) => {
      const fn = windows.get(id)
      const t = fn?.()
      if (!t) return
      end()
      window_ = id
      begin(t)
    })
    api.events.on('ui:closed', ({ id }) => {
      if (id === window_) end()
    })

    // --- every frame: the shot follows the two, they face each other --------------------------------
    const p0 = new T.Vector3()
    const n0 = new T.Vector3()
    const input: ShotInput = { px: 0, py: 0, pz: 0, nx: 0, ny: 0, nz: 0, viewYaw: 45, flip: false, aspect: 1, cfg }
    /** Side of the shot chosen at the start (and kept unless it gets blocked). */
    let flip = false
    /** The shot of these two is taken: it stays as it is. */
    let framed = false
    const goal = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, zoom: 1, clip: 1 }
    let startYaw = 45
    /** Stepping up goes by the walking rules, as the player's own walk: else the two would pull them to and fro. */
    const walker = api.walk.walker({ radius: cfg.footprint, step: 0, drop: 0 })
    const body = { x: 0, y: 0, z: 0 }
    /** They can come no nearer (or have come): they stand, whatever it is that keeps them off. */
    let stood = false
    api.systems.add({
      id: 'shot',
      phase: 'frame',
      run: ({ dt }) => {
        const t = who
        const p = player()
        if (!t || !p?.transform || !posOf(t, n0)) return
        const pt = p.transform
        // step up (or back, when right on top of them) and turn to each other
        const dx = n0.x - pt.x
        const dz = n0.z - pt.z
        const dist = Math.hypot(dx, dz)
        const step = dist > 0.01 ? standOff(dist, cfg.talkDistance, cfg.stepSpeed, dt) : 0
        // where they stand now, or will once they have stepped up: the shot is of that
        let moving = false
        if (step === 0) stood ||= dist <= cfg.talkDistance * 2
        else if (!stood) {
          body.x = pt.x
          body.y = pt.y
          body.z = pt.z
          walker.move(body, (dx / dist) * step, (dz / dist) * step)
          const left = Math.abs(Math.hypot(n0.x - body.x, n0.z - body.z) - cfg.talkDistance)
          if (Math.abs(dist - cfg.talkDistance) - left > Math.abs(step) * 0.3) {
            pt.x = body.x
            pt.z = body.z
            moving = true
          } else stood = true
        }
        if (p.biped) p.biped.speed = moving ? cfg.stepSpeed / cfg.stepPace : 0
        const k = Math.min(1, cfg.turnSpeed * dt)
        const at = visits.place
        turn(pt, service.cheat(at ? Math.atan2(at.x - pt.x, at.z - pt.z) : Math.atan2(dx, dz)), k)
        if (!isObj(t) && t.transform && !t.villager) turn(t.transform, service.cheat(at ? Math.atan2(at.x - n0.x, at.z - n0.z) : Math.atan2(-dx, -dz)), k)
        if (!closeups() || !take) return
        if (moving || !framed) {
          p0.set(pt.x, pt.y, pt.z)
          input.px = p0.x
          input.py = p0.y
          input.pz = p0.z
          input.nx = n0.x
          input.ny = n0.y
          input.nz = n0.z
          input.aspect = typeof window === 'undefined' ? 1 : window.innerWidth / Math.max(1, window.innerHeight)
          // sides are chosen against the view the conversation started from (the shot moves the view)
          input.viewYaw = startYaw
          input.flip = flip
          // pick a side the camera can see the two from
          if (!framed) {
            const here = blocked(shotFor(input), n0, p0)
            if (here > 0) {
              input.flip = !flip
              if (blocked(shotFor(input), n0, p0) < here) flip = !flip
              input.flip = flip
            }
          }
          Object.assign(goal, shotFor(input))
          frames.get(window_ ?? '')?.(goal, input.aspect)
          framed = true
        }
        if (visits.run(take, goal, dt)) return
        // ease towards it, so someone else joining is a camera move, not a cut
        const f = 1 - Math.exp(-cfg.follow * dt)
        const s = take
        s.target.x += (goal.x - s.target.x) * f
        s.target.y += (goal.y - s.target.y) * f
        s.target.z += (goal.z - s.target.z) * f
        s.yaw += (((((goal.yaw - s.yaw) % 360) + 540) % 360) - 180) * f
        s.pitch += (goal.pitch - s.pitch) * f
        s.zoom *= Math.pow(goal.zoom / s.zoom, f)
        s.clip += (goal.clip - s.clip) * f
      },
    })

    /** Something standing at (x, z) reaches height y — a tree's crown spreads over the cells around it too. */
    const standsThere = (x: number, y: number, z: number): boolean => {
      const ground = api.world.surfaceY(x, z)
      const tall = (b: Entity | undefined) => !!b && y < ground + (b.blocker?.h ?? 3)
      if (tall(api.world.blockerAt(x, z))) return true
      if (y < ground + 1.2) return false
      return (
        tall(api.world.blockerAt(x + 1, z)) || tall(api.world.blockerAt(x - 1, z)) || tall(api.world.blockerAt(x, z + 1)) || tall(api.world.blockerAt(x, z - 1))
      )
    }

    /** How much blocks or things standing there hide the faces from this shot (0 = a clear view). */
    const blocked = (s: { yaw: number; pitch: number; clip: number }, speaker: typeof pos, listener: typeof pos): number => {
      const yaw = (s.yaw * Math.PI) / 180
      const pitch = (s.pitch * Math.PI) / 180
      const ux = Math.sin(yaw) * Math.cos(pitch)
      const uz = Math.cos(yaw) * Math.cos(pitch)
      const uy = Math.sin(pitch)
      // walk from each face towards the camera, up to where the shot cuts things away; the speaker's
      // face and near things count more
      // across the screen: a head is about a block wide, so look past both its sides too
      const rx = Math.cos(yaw)
      const rz = -Math.sin(yaw)
      let score = 0
      for (let ray = 0; ray < 6; ray++) {
        const f = ray < 3 ? speaker : listener
        const weight = ray < 3 ? 2 : 1
        const side = ((ray % 3) - 1) * 0.4
        for (let d = 0.45; d < s.clip; d += 0.25) {
          const x = Math.floor(f.x + rx * side + ux * d)
          const y = f.y + cfg.eyeHeight + uy * d
          const z = Math.floor(f.z + rz * side + uz * d)
          // at face height and at body height
          const hit = api.world.isSolid(x, Math.floor(y), z) || api.world.isSolid(x, Math.floor(y - 0.6), z) || standsThere(x, y, z)
          if (hit) score += (s.clip - d) * weight
        }
      }
      return score
    }

    // --- black bars --------------------------------------------------------------------------------
    api.ui.slot('screen', () => {
      const h = `calc(${(bars.value ? cfg.bars : 0) * 100} * var(--ui-vh))`
      const bar = { position: 'absolute', left: 0, right: 0, height: h, background: '#120d14', transition: 'height 0.6s ease' } as const
      return (
        <>
          <div style={{ ...bar, top: 0 }} />
          <div style={{ ...bar, bottom: 0 }} />
        </>
      )
    })
  },
})

function turn(t: { rotY: number }, want: number, k: number): void {
  const d = Math.atan2(Math.sin(want - t.rotY), Math.cos(want - t.rotY))
  t.rotY += d * k
}
