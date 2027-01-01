/**
 * Conversations as little scenes: when a dialogue opens, the camera glides down from the island view
 * to a low close-up of the two characters, the player steps up and both turn to each other, black
 * bars slide in, and the faces come alive — the one speaking moves their lips with the letters and shows
 * what the line says, the other listens with the mouth shut and reacts. It is one still shot with the two of
 * them in it, from the clearest side; it moves only to take in someone else who joins. Everything in front of
 * them is cut away, and whoever stands there fades.
 *
 * Plugins mark their dialogue windows with `cutscene:talk.conversation(windowId, () => who)` and
 * report lines, typing and letters (`line`, `typing`, `letter`); the rest happens here. The player can turn the
 * close-ups off in the settings; faces still play then.
 */
import { definePlugin, registerStrings, signal, z, type CameraShot, type Entity, type PluginApi, type Services } from '@sdk'
import { GLADLY } from '@shared/gladly'
import type { Place } from '@shared/place'
import { clearest, clearView, fromBehind, keepSide, keepWhole, standing, turnedAway, type Tops } from './clearView'
import { passers } from './passers'
import { cheatTo, shotFor, type Shot, type ShotInput } from './shot'
import { stance } from './stance'
import { setupVisits } from './visit'

registerStrings('en', {
  Да: 'Yes',
  Нет: 'No',
  'Разговоры крупным планом': 'Talks close up',
  'Камера опускается к собеседникам и стоит на месте, по краям — полосы как в кино.':
    'The camera comes down to those who talk and keeps still, with bars along the edges as in a film.',
})

type Obj = InstanceType<PluginApi['render']['three']['Object3D']>
/** A character: an entity, or one a room put there itself, an object of the scene (the shopkeeper). */
type Target = Entity | Obj
type Expression = NonNullable<ReturnType<Services['faces:control']['ofLine']>>

export interface Cutscene {
  /**
   * While window `windowId` is open, it is a conversation with `who()` (an entity or an object of the scene). `frame`: whoever
   * knows the place sets the shot (over the usual one, which comes filled in; `aspect`: the screen's width / height).
   * `front`: where the desk looks (degrees) which they stay behind: they are not filmed from behind.
   * `tops`: how high what stands on the floor of the room reaches: the camera looks over the lower things, and cuts none of them open.
   */
  conversation(windowId: string, who: () => Target | null | undefined, frame?: ((shot: Shot, aspect: number) => void) | null, front?: number, tops?: Tops): void
  /** Start a conversation by hand (it ends with `end`); during one, turn to someone else (the camera moves, no cut). */
  begin(who: Target): void
  /** A line said by `speaker` (default: whom the player talks with): their face shows what it says (a leading `[joy]` tag wins). */
  line(text: string, speaker?: Target | null): void
  /** Their line is being typed: lips move. */
  typing(on: boolean, speaker?: Target | null): void
  /** Letter `at` of the line was typed: the lips of whoever is speaking take its form (from `ui.Dialogue`'s `onBlip`). */
  letter(at: number, text: string): void
  end(): void
  /**
   * Look at this place while it is spoken of: both turn to it, the one speaking points, and the camera goes there; from
   * one place straight to the next, with null back to the two. Without close-ups they only look that way.
   */
  show(place: Place | null): void
  /** The camera is at such a place, or on its way there or back. */
  readonly away: boolean
  readonly active: boolean
  /** Is it `who` the player talks to now (not somebody else near them)? */
  with(who: Target): boolean
  /** How high each of the black bars is (a share of the screen), for another picture that is to keep the shape of this one. */
  bars(): number
  /** How far apart (blocks, across the ground) the player and whom they talk to stand; null outside a conversation. */
  readonly gap: number | null
  /**
   * "Cheating to the camera": an angle someone faces in the scene (rotY) turned part of the way
   * towards the camera, so faces read on screen while they still look at each other. It goes by any talk there is:
   * someone who may stand by while the player talks to another asks `with` first.
   */
  cheat(rotY: number): number
}

declare module '@sdk' {
  interface Services {
    'cutscene:talk': Cutscene
  }
}

const OPTION = 'cutscene:closeups'
/** Where the words of a talk (a window at the foot of the screen) and the answers over them begin. */
const WORDS = '.cl-backdrop:not(.leaving) [data-align="bottom"] :is(.cl-dialogue-speaker, .cl-choices)'

const Config = z.object({
  /** Seconds to glide into the close-up and back out. */
  blendIn: z.number().min(0.05).max(4).default(0.9).meta({ label: 'blend in (s)', step: 0.05 }),
  blendOut: z.number().min(0.05).max(4).default(0.7).meta({ label: 'blend out (s)', step: 0.05 }),
  /** Zoom of the close-up (the usual view is 1…6). */
  zoom: z.number().min(1).max(20).default(8.4).meta({ step: 0.1 }),
  /** The two fit when they stand this far apart (blocks); farther apart, the shot widens. */
  fit: z.number().min(0.5).max(8).default(1.8).meta({ step: 0.1 }),
  /** Camera height in degrees above the ground (the island view is higher). */
  pitch: z.number().min(2).max(60).default(12).meta({ step: 1 }),
  /** …and so much more on the island where no mist hides what is far off (quick graphics): the whole of it would be drawn behind the two. */
  plainPitch: z.number().min(0).max(40).default(8).meta({ label: 'pitch without mist', step: 1 }),
  /** The camera looks at this height above the feet (blocks): the faces stand over the words. */
  focus: z.number().min(0).max(3).default(0.72).meta({ step: 0.02 }),
  /** The screen shape (width / height) the two-shot is composed for: on a narrower one (a phone upright) it widens. */
  aspect: z.number().min(0.3).max(3).default(1.3).meta({ step: 0.05 }),
  /** …and the faces stand higher there, over the words and the answers. */
  raise: z.number().min(0).max(1).default(0.45).meta({ step: 0.05 }),
  /** …and on a screen this low (px), a phone on its side. */
  raiseLow: z.number().min(0).max(1).default(0.24).meta({ step: 0.02 }),
  low: z.number().min(0).max(1000).default(540).meta({ step: 10 }),
  /** How often it looks how much of an upright screen the words take (s). */
  look: z.number().min(0.05).max(2).default(0.2).meta({ step: 0.05 }),
  /** One stands (or sits) higher than the other: the shot widens by this share for a block of that. */
  steep: z.number().min(0).max(2).default(0.45).meta({ label: 'wider on a slope', step: 0.05 }),
  /** How high the eyes of the lowest of them are above the feet (blocks): over a counter all of their face is to be seen. */
  eyeHeight: z.number().min(0).max(3).default(0.96).meta({ step: 0.05 }),
  /** Everything nearer to the camera than this in front of the nearer of the two (blocks) is cut away. */
  clipMargin: z.number().min(0.2).max(4).default(0.7).meta({ label: 'clip margin', step: 0.05 }),
  /** A tree standing before anything this near to the middle between them (blocks) opens. */
  clear: z.number().min(0).max(4).default(1).meta({ step: 0.05 }),
  /** Seconds someone else who stands before them takes to fade out of the picture, and back into it. */
  fade: z.number().min(0.01).max(2).default(0.3).meta({ label: 'others fade (s)', step: 0.05 }),
  /** Where the camera may go round them for a clearer view (degrees from square on, at either side)… */
  sides: z.array(z.number().min(-80).max(80)).default([0, 15, -15, 30, -30]),
  /** …and how much must be in the way before it goes to the far side, or this far round (45°). */
  aside: z.number().min(0).max(20).default(0.5).meta({ step: 0.1 }),
  /** In a room it may also look down more steeply, over what stands on a counter or a shelf on either side (degrees more)… */
  rises: z.array(z.number().min(0).max(60)).default([0, 8, 16, 20, 24, 28, 32]),
  /** …and how much must be in the way before it goes up by 10°. */
  steeper: z.number().min(0).max(20).default(0.7).meta({ step: 0.1 }),
  /** …and how much before either is filmed 45° further from behind than `facing` (they cannot turn to it all the way). */
  turned: z.number().min(0).max(20).default(2).meta({ step: 0.1 }),
  /** Whoever stays behind a desk or a bench is seen from no further round than this (degrees from where the desk looks). */
  front: z.number().min(0).max(180).default(75).meta({ step: 1 }),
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
  /** In a room they stand so far off the counters (blocks), or the edge of one is before their face. */
  elbow: z.number().min(0).max(0.5).default(0.45).meta({ step: 0.01 }),
  /** How quickly both turn to face each other (1/s). */
  turnSpeed: z.number().min(0.5).max(30).default(8).meta({ label: 'turn speed', step: 0.5 }),
  /** Both turn from each other towards the camera ("cheating") until it sees them this far from the front (degrees), so
   * their faces show (heads and eyes go the rest of the way to each other); nobody turns away by more than `cheat`. */
  facing: z.number().min(0).max(90).default(24).meta({ step: 1 }),
  cheat: z.number().min(0).max(90).default(82).meta({ step: 1 }),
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
const NODS = ['nod'] as const
const RAD = Math.PI / 180
/** They are where they should be within this (blocks); the other one moved further than that: it is worked out anew. */
const THERE = 0.02
const SHIFTED = 0.05
/** From no higher than usual: under the sky what stands before the two opens. */
const LEVEL = [0]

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
    const fronts = new Map<string, number>()
    const heights = new Map<string, Tops>()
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
    /** Whose line is said now. */
    let speaker: Target | null = null
    let window_: string | null = null
    /** An open conversation window whose other one is not there yet. */
    let waiting: string | null = null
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

    /** Who speaks moves the lips, the other one listens. */
    const hears = (by: Target) => {
      const f = faces()
      const p = player()
      if (speaker && speaker !== by) f?.talk(speaker, false)
      speaker = by
      if (who) f?.listen(who, by !== who)
      if (p) f?.listen(p, by !== p)
    }
    const release = (t: Target) => {
      const f = faces()
      f?.look(t, null)
      f?.talk(t, false)
      f?.listen(t, false)
    }
    const begin = (t: Target) => {
      const p = player()
      if (!p) return
      const was = who
      if (was === t) return // (their next line)
      who = t
      framed = false
      stood = false
      placed = false
      const f = faces()
      if (was) release(was)
      f?.look(t, p)
      f?.look(p, t)
      hears(t)
      if (was) return // already in a scene: the shot glides over to them
      startYaw = cam.viewYaw
      if (!closeups()) return
      // (the shot starts where the camera is now: no jump)
      take = cam.shot(cfg.blendIn)
      take.indoors = true
      take.clear = cfg.clear
      bars.value = true
      shot = api.control.hold('cutscene:talk', { hideHud: true })
    }
    const end = () => {
      if (!who) return
      const p = player()
      release(who)
      if (p) release(p)
      who = speaker = null
      window_ = null
      take?.end(visits.away ? cfg.backOut : cfg.blendOut)
      visits.end()
      take = null
      bars.value = false
      shot = shot?.() ?? null
    }

    const visits = setupVisits(api, cfg, standing(api))
    const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!
    /** A gesture, unless they are at one: played at once by one a room put there itself. */
    const move = (t: Target, name: (typeof GLAD | typeof CALM)[number]) => {
      if (isObj(t)) {
        const clips = api.render.models.skinned(t)
        clips?.once(name)
        if (GLADLY.has(name)) clips?.glad(1)
      } else if (t.biped && !t.biped.action) t.biped.action = { name, t: 0 }
    }

    const service: Cutscene = {
      conversation(id, fn, frame, front, tops) {
        windows.set(id, fn)
        if (front !== undefined) fronts.set(id, front)
        if (tops) heights.set(id, tops)
        if (frame) frames.set(id, frame)
      },
      begin,
      end,
      line(text, by) {
        if (!who) return
        const says = by ?? who
        const p = player()
        const hearer = says === who ? p : who
        hears(says)
        const f = faces()
        const expr = f?.ofLine(text) ?? null
        const glad = expr === 'joy' || expr === 'love'
        // body language: hands and nods now and then (not of the sad: they only hang their heads a little, see `faces`)
        if (expr !== 'sad' && Math.random() < cfg.gestures) move(says, pick(glad ? GLAD : CALM))
        if (f && expr) f.show(says, expr, cfg.lineSeconds)
        const echo = expr && ECHO[expr]
        if (!hearer) return
        if (f && echo) f.show(hearer, echo, cfg.lineSeconds * 0.6)
        // …and who listens does so with their whole self: a nod, a wave back, a clap
        if (Math.random() < cfg.answers) move(hearer, pick(glad ? GLAD : NODS))
      },
      typing(on, by) {
        const says = by ?? who
        if (!who || !says) return
        if (on) hears(says)
        faces()?.talk(says, on)
      },
      letter(at, text) {
        if (speaker) faces()?.letter(speaker, at, text)
      },
      show(place) {
        visits.show(place, take)
        if (place && who && !isObj(who) && who.biped) who.biped.action = { name: 'point', t: 0 }
      },
      get away() {
        return visits.away
      },
      bars: () => cfg.bars,
      get active() {
        return who !== null
      },
      with: (t) => who === t,
      get gap() {
        const p = player()
        if (!who || !p || !posOf(who, gapAt)) return null
        return Math.hypot(gapAt.x - p.transform.x, gapAt.z - p.transform.z)
      },
      cheat(rotY) {
        if (!who || cam.shotWeight === 0) return rotY
        // (the camera looks along -(sin yaw, cos yaw): facing it means rotY = yaw)
        const to = cheatTo(rotY, goal.yaw * RAD, cfg.facing * RAD, cfg.cheat * RAD)
        return rotY + (to - rotY) * cam.shotWeight
      },
    }
    api.services.provide('cutscene:talk', service)

    api.events.on('ui:opened', ({ id }) => {
      const fn = windows.get(id)
      if (!fn) return
      const t = fn()
      // (nobody there yet: a keeper who is only being placed. It begins as soon as there is)
      waiting = t ? null : id
      if (!t) return
      end()
      window_ = id
      begin(t)
    })
    api.events.on('ui:closed', ({ id }) => {
      if (id === waiting) waiting = null
      if (id === window_) end()
    })

    // --- every frame: the shot follows the two, they face each other --------------------------------
    /** Where the player stands in the shot, and where the other one. */
    const p0 = new T.Vector3()
    const n0 = new T.Vector3()
    const lens = { half: 1, spread: 1 }
    const input: ShotInput = { px: 0, py: 0, pz: 0, nx: 0, ny: 0, nz: 0, viewYaw: 45, flip: false, turn: 0, aspect: 1, low: false, lens, cfg }
    const tops = () => heights.get(window_ ?? '')
    const hiding = clearView(api, cfg, lens, tops)
    const hidden = (s: Shot) => {
      const front = fronts.get(window_ ?? '')
      return hiding(s, n0, p0) + turnedAway(s.yaw, n0, p0, cfg.facing, cfg.cheat) * cfg.turned + (front === undefined ? 0 : fromBehind(s.yaw, front, cfg.front))
    }
    const film = (i: ShotInput): Shot => {
      const s = shotFor(i)
      const known = api.interiors.current ? tops() : undefined
      if (known) keepWhole(s, lens, i.aspect, Math.min(i.py, i.ny), known)
      return s
    }
    /** The shot of these two is taken: it stays as it is… */
    let framed = false
    /** …unless the screen has another shape since (a phone turned round). */
    let reshaped = false
    if (typeof window !== 'undefined') {
      const reshape = () => {
        reshaped = true
        free.to = 1
      }
      window.addEventListener('resize', reshape)
      api.onDispose(() => window.removeEventListener('resize', reshape))
    }
    // …or more has been said and asked over the picture of an upright one: the faces go up, and don't come down again
    const free = { from: 0, to: 1 }
    let looked = 0
    const lookAround = (dt: number) => {
      if (typeof document === 'undefined' || (looked += dt) < cfg.look) return
      looked = 0
      if (!framed) free.to = 1
      let top = 1
      for (const e of document.querySelectorAll(WORDS)) top = Math.min(top, e.getBoundingClientRect().top / window.innerHeight)
      if (top >= free.to) return
      free.to = top
      reshaped = true
    }
    const goal = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, zoom: 1, clip: 1 }
    let startYaw = 45
    const others = passers(api, () => cfg.fade)
    // (after the engine has placed everyone and shown them)
    api.systems.add({
      id: 'others',
      phase: 'render',
      run: ({ dt }) => {
        const p = player()
        if (p) others(who && take && framed ? goal : null, p, who, p.transform, n0, dt)
      },
    })
    /** Stepping up goes by the walking rules, as the player's own walk: else the two would pull them to and fro. */
    const walker = api.walk.walker({ radius: cfg.footprint, step: 0, drop: 0 })
    const body = { x: 0, y: 0, z: 0 }
    /** They can come no nearer (or have come): they stand, whatever it is that keeps them off. */
    let stood = false
    /** It is worked out where the player will stand (`p0`), for the other one being here. */
    let placed = false
    const metAt = new T.Vector3()
    const solid = (x: number, y: number, z: number) => api.world.isSolid(x, y, z)
    api.systems.add({
      id: 'shot',
      phase: 'frame',
      run: ({ dt }) => {
        const late = waiting && !who ? windows.get(waiting)?.() : null
        if (late) {
          window_ = waiting
          waiting = null
          begin(late)
        }
        const t = who
        const p = player()
        if (!t || !p?.transform || !posOf(t, n0)) return
        const pt = p.transform
        // step up (or back, when right on top of them) and turn to each other
        const dx = n0.x - pt.x
        const dz = n0.z - pt.z
        const dist = Math.hypot(dx, dz)
        if (!stood && (!placed || Math.hypot(n0.x - metAt.x, n0.z - metAt.z) > SHIFTED)) {
          placed = true
          metAt.copy(n0)
          p0.set(pt.x, pt.y, pt.z)
          stance(p0, n0, walker, cfg.talkDistance, cfg.elbow, api.interiors.current ? solid : null)
        }
        let moving = false
        const left = Math.hypot(p0.x - pt.x, p0.z - pt.z)
        if (!stood && left > THERE) {
          const step = Math.min(1, (cfg.stepSpeed * dt) / left)
          body.x = pt.x
          body.y = pt.y
          body.z = pt.z
          walker.move(body, (p0.x - pt.x) * step, (p0.z - pt.z) * step)
          if (left - Math.hypot(p0.x - body.x, p0.z - body.z) > left * step * 0.3) {
            pt.x = body.x
            pt.z = body.z
            moving = true
          } else stood = true
        } else stood ||= dist <= cfg.talkDistance * 2
        if (p.biped) p.biped.speed = moving ? cfg.stepSpeed / cfg.stepPace : 0
        const k = Math.min(1, cfg.turnSpeed * dt)
        const at = visits.place
        turn(pt, service.cheat(at ? Math.atan2(at.x - pt.x, at.z - pt.z) : Math.atan2(dx, dz)), k)
        // (neighbours turn by themselves, but for in a room: there the island's life stands still)
        if (!isObj(t) && t.transform && (!t.villager || api.interiors.current))
          turn(t.transform, service.cheat(at ? Math.atan2(at.x - n0.x, at.z - n0.z) : Math.atan2(-dx, -dz)), k)
        if (!closeups() || !take) return
        lookAround(dt)
        if (moving || !framed || reshaped) {
          reshaped = false
          input.py = pt.y
          input.nx = n0.x
          input.ny = n0.y
          input.nz = n0.z
          input.aspect = typeof window === 'undefined' ? 1 : window.innerWidth / Math.max(1, window.innerHeight)
          input.low = typeof window !== 'undefined' && window.innerHeight <= cfg.low
          const inside = !!api.interiors.current
          input.above = inside || api.render.weather.drawsMist ? 0 : cfg.plainPitch
          // sides are chosen against the view the conversation started from (the shot moves the view)
          input.viewYaw = startYaw
          const c = api.engineConfig.camera
          free.from = cfg.bars
          input.free = free
          lens.half = c.viewSize / 2
          lens.spread = Math.tan((c.fov / 2) * RAD)
          if (!framed) {
            // the side it is seen best from, once they have stepped up
            input.px = p0.x
            input.pz = p0.z
            clearest(input, cfg, inside ? cfg.rises : LEVEL, film, hidden)
            keepSide(input, shotFor)
            startYaw = input.viewYaw
          }
          input.px = pt.x
          input.pz = pt.z
          Object.assign(goal, film(input))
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

    // --- black bars --------------------------------------------------------------------------------
    api.ui.slot('screen', () => {
      const h = `calc(${(bars.value ? cfg.bars : 0) * 100} * var(--ui-vh))`
      const bar = { position: 'absolute', left: 0, right: 0, height: h, background: '#120d14', transition: 'height 0.6s ease' } as const
      return (
        // (a window on its sheet, unless it is a talk, or stands beside one, has them out of its way: the theme's `.cl-bars`)
        <div class="cl-bars">
          <style>{`:root { --cl-bars: ${h}; }`}</style>
          <div style={{ ...bar, top: 0 }} />
          <div style={{ ...bar, bottom: 0 }} />
        </div>
      )
    })
  },
})

function turn(t: { rotY: number }, want: number, k: number): void {
  const d = Math.atan2(Math.sin(want - t.rotY), Math.cos(want - t.rotY))
  t.rotY += d * k
}
