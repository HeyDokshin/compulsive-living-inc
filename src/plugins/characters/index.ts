/**
 * Procedural animation for two-legged rigs (player now, villagers later).
 * Any entity with a rig view and a `biped` component walks, swings its arms and breathes; a skinned
 * glTF character (`skin`) plays its own idle / walk / run clips and the actions it has clips for.
 * Gameplay code only sets `biped.speed` (0 = idle, 1 = walking pace, >1 = running) and starts
 * one-shot actions with `biped.action = { name: 'swing' | 'pickup', t: 0 }`.
 */
import { definePlugin, seededRandom, z, type Entity, type SkinnedAnim } from '@sdk'
import { GLADLY } from '@shared/gladly'
import { Idler, type Around, type Habits } from '@shared/idle'
import { angleDelta, stepSpring, type SpringState } from './spring'

const ACTIONS = ['swing', 'chop', 'dig', 'water', 'pickup', 'wave', 'cheer', 'nod', 'sad', 'clap', 'present', 'point', 'row', 'climb'] as const
export type BipedAction = (typeof ACTIONS)[number]
/** What one keeps doing instead of standing or walking: sitting, sitting and rowing, waving (`L`: with the left hand) or writing. */
export type BipedPose = 'seated' | 'rowing' | 'seatedWave' | 'seatedWaveL' | 'writing'
/** The same move from a seat, where a body has one: a whole body's own would stand it up. */
const SEATED: Partial<Record<BipedAction, string>> = { wave: 'seatedWaveL', nod: 'seatedNod', cheer: 'seatedCheer', clap: 'seatedClap', sad: 'seatedSad' }
/** One walks backwards when more than this share of the way goes there. */
const ASLANT = 0.3
/** Seconds an action lasts. */
const LASTS: Record<BipedAction, number> = {
  swing: 0.42,
  chop: 0.42,
  dig: 0.42,
  water: 0.42,
  pickup: 0.5,
  wave: 1.1,
  cheer: 0.9,
  nod: 0.7,
  sad: 1.3,
  clap: 1,
  present: 2.4,
  point: 1.8,
  row: 4,
  climb: 0.7,
}

/** Someone's body in the picture. */
type Seen = Readonly<{ visible: boolean; position: Point }>
/** What a room puts there by itself (an object of the scene). */
type Thing = Readonly<{ id: number; visible: boolean; position: Point }>
type Point = Readonly<{ x: number; y: number; z: number }>

declare module '@sdk' {
  interface Services {
    /** Not saved. */
    'characters:pose': {
      /** Someone sits (rows, writes, waves from the seat) until told otherwise: `null` stands them up. */
      set(e: Entity, pose: BipedPose | null): void
      /** Whom or what their eyes follow (world; read every frame); null: nobody; without: as everyone's do, the player who is near. */
      gaze(e: Entity | Thing, at?: Point | null): void
      /** What they do more or less than others with nothing to do; null: as everyone. */
      habits(e: Entity | Thing, habits: Habits | null): void
      /**
       * Every frame of a character that is a thing of a room and no entity (`render.views.place`): it does what an entity
       * does by itself. It looks at the player near by and is glad when they come up, the player looks at it, and `still`
       * (with nothing to do) it finds something to do.
       */
      placed(thing: Thing, clips: SkinnedAnim, still: boolean, dt: number): void
    }
  }
  interface Components {
    biped?: {
      speed: number
      phase?: number
      blend?: number
      /** Both hands on something in front: pushing it, or pulling it and walking backwards. */
      grip?: 'push' | 'pull' | null
      /** One-shot action animation: set `{ name, t: 0 }`, the animation advances `t` and clears it. */
      action?: { name: BipedAction; t: number; duration?: number } | null
    }
  }
}

const Config = z.object({
  /** Anything faster over the ground (blocks/s) is being put somewhere else, not walking. */
  topSpeed: z.number().min(1).max(60).default(12).meta({ label: 'top speed', step: 1 }),
  /** How much of each frame goes into how fast one is found to go (1: just the last one). */
  paceSmoothing: z.number().min(0.02).max(1).default(0.2).meta({ label: 'pace smoothing', step: 0.02 }),
  stride: z.number().min(1).max(30).default(11).meta({ label: 'steps per unit speed', step: 0.5 }),
  legSwing: z.number().min(0).max(1.5).default(0.75).meta({ label: 'leg swing (rad)', step: 0.05 }),
  armSwing: z.number().min(0).max(1.5).default(0.6).meta({ label: 'arm swing (rad)', step: 0.05 }),
  bob: z.number().min(0).max(2).default(0.55).meta({ label: 'bounce (voxels)', step: 0.05 }),
  breathe: z.number().min(0).max(1).default(0.18).meta({ label: 'idle breathing', step: 0.01 }),
  blendSpeed: z.number().min(1).max(30).default(10).meta({ label: 'walk/idle blend', step: 0.5 }),
  /** Relaxed plush stance: arms angle gently outward & slightly forward instead of stiff soldier sides. */
  armRest: z.number().min(0).max(0.5).default(0.24).meta({ label: 'idle arm outward (rad)', step: 0.01 }),
  armForward: z.number().min(0).max(0.5).default(0.08).meta({ label: 'idle arm forward (rad)', step: 0.01 }),
  /** Arms held out to a thing that is pushed or pulled. */
  gripReach: z.number().min(0).max(2).default(1.35).meta({ label: 'grip arms (rad)', step: 0.05 }),
  holdBend: z.number().min(0).max(1).default(0.32).meta({ label: 'held tool arm bend (rad)', step: 0.02 }),
  idleSway: z.number().min(0).max(0.2).default(0.025).meta({ label: 'idle hip sway (rad)', step: 0.005 }),
  /** With nothing to do one stretches, looks at the sky, shivers in the snow: seconds before the first, between them (0: never), and how many more by chance. */
  idleAfter: z.number().min(0).max(120).default(5).meta({ label: 'first idle gesture (s)', step: 1 }),
  idleEvery: z.number().min(0).max(120).default(7).meta({ label: 'idle gestures every (s)', step: 1 }),
  idleMore: z.number().min(0).max(120).default(8).meta({ label: 'idle gestures: up to more (s)', step: 1 }),
  /** Night, for a yawn, by the clock (hours); cold under so many degrees. */
  yawnFrom: z.number().min(0).max(24).default(21).meta({ label: 'yawns from (h)', step: 0.5 }),
  yawnTo: z.number().min(0).max(24).default(7).meta({ label: 'yawns to (h)', step: 0.5 }),
  coldBelow: z.number().min(-40).max(40).default(3).meta({ label: 'cold below (°C)', step: 1 }),
  /** Someone is glad to see the player come this near (blocks; 0: never), the first time in so many seconds. */
  greetNear: z.number().min(0).max(12).default(2.5).meta({ label: 'glad to see one from (blocks)', step: 0.1 }),
  greetEvery: z.number().min(0).max(600).default(60).meta({ label: 'glad again after (s)', step: 5 }),
  /** How often it is looked whether a wall is between the player and whoever they glance at (s). */
  wallEvery: z.number().min(0).max(5).default(0.3).meta({ label: 'looks for a wall every (s)', step: 0.1 }),
  /** A tool that hits something: the move stands still so long (seconds) and the arms shake (degrees per unit of the tool's `recoil`). */
  hitStop: z.number().min(0).max(0.3).default(0.055).meta({ label: 'hit stop (s)', step: 0.005 }),
  hitShake: z.number().min(0).max(120).default(45).meta({ label: 'hit shake (°)', step: 1 }),
  /** A rig that sits: the legs out in front (rad), the arms' reach and pull at the oars (rad), strokes a second. */
  seat: z
    .object({
      legs: z.number().default(1.45),
      reach: z.number().default(1.1),
      pull: z.number().default(0.6),
      strokes: z.number().default(0.5),
      waveArm: z.number().default(2.7),
    })
    .default({ legs: 1.45, reach: 1.1, pull: 0.6, strokes: 0.5, waveArm: 2.7 }),
})

/** One is seen by the top of the face, so high over the feet (blocks): over a counter, not over a wall… */
const FACE = 1.15
/** …and looked at no further off than this (`glanceToward`); the way there is felt in such steps. */
const SEEN = 5
const FEEL = 0.4
/** What says it is higher than this is a house: furniture says so much whatever its height, and a trunk hides nobody. */
const THING = 2

interface Parts {
  legL?: PartRef
  legR?: PartRef
  armL?: PartRef
  armR?: PartRef
  body?: PartRef
  head?: PartRef
  tail?: PartRef
  neck?: PartRef
  bag?: PartRef
  /** Secondary spring states for tail/scarf/bag inertia (F16). */
  springs?: {
    lastYaw: number
    tailY: SpringState
    tailX: SpringState
    bounce: SpringState
  }
}
interface PartRef {
  obj: { rotation: { x: number; y: number; z: number }; position: { y: number }; getObjectByName?: (name: string) => unknown }
  restY: number
}

export default definePlugin({
  id: 'characters',
  version: '0.1.0',
  description: 'Процедурная анимация двуногих ригов (ходьба, бег, дыхание)',
  optionalDependsOn: ['weather'],

  setup(api) {
    const cfg = api.config.define(Config)
    api.placement.mark('biped', 'body')
    api.components.define(
      'biped',
      z.object({
        speed: z.number().default(0),
        phase: z.number().optional(),
        blend: z.number().optional(),
        grip: z.enum(['push', 'pull']).nullable().optional(),
        action: z
          .object({ name: z.enum(ACTIONS), t: z.number(), duration: z.number().optional() })
          .nullable()
          .optional(),
      }),
    )
    const cache = new WeakMap<object, Parts>()
    const poses = new WeakMap<object, BipedPose>()
    const gazes = new WeakMap<object, Point | null>()
    const habits = new WeakMap<object, Habits>()
    api.services.provide('characters:pose', {
      set: (e, pose) => void (pose ? poses.set(e, pose) : poses.delete(e)),
      gaze: (e, at) => void (at === undefined ? gazes.delete(e) : gazes.set(e, at)),
      habits: (e, own) => void (own ? habits.set(e, own) : habits.delete(e)),
      placed(thing, clips, still, dt) {
        const focus = playerAt()
        lookFrom(thing, clips, focus)
        if (focus && thing.visible) meet(thing, thing, clips, focus)
        idleAbout(thing, thing.id, clips, still && !api.control.locked && !api.ui.modalOpen.value, dt)
      },
    })

    const partsOf = (e: Entity): Parts => {
      const view = e.view!
      let p = cache.get(view)
      if (!p || !p.body) {
        p = {}
        for (const name of ['legL', 'legR', 'armL', 'armR', 'body', 'head', 'tail', 'neck', 'bag'] as const) {
          const obj = view.getObjectByName(name)
          if (obj) p[name] = { obj, restY: obj.position.y }
        }
        p.springs = {
          lastYaw: e.transform?.rotY ?? 0,
          tailY: { x: 0, v: 0 },
          tailX: { x: 0, v: 0 },
          bounce: { x: 0, v: 0 },
        }
        cache.set(view, p)
      }
      return p
    }

    // how fast each really goes over the ground: its steps keep to it (as drawn, so it is smooth)
    interface Went {
      x: number
      z: number
      far: number
      /** …of it the way it faces: less than nothing walking backwards. */
      ahead: number
      back: boolean
      time: number
      speed: number | undefined
    }
    const went = new WeakMap<object, Went>()
    const goes = (view: NonNullable<Entity['view']>, rotY: number, dt: number): Went => {
      const { x, z } = view.position
      let w = went.get(view)
      if (!w) went.set(view, (w = { x, z, far: 0, ahead: 0, back: false, time: 0, speed: undefined }))
      // over a few frames: they are not all as long as each other
      w.far += (Math.hypot(x - w.x, z - w.z) - w.far) * cfg.paceSmoothing
      w.ahead += ((x - w.x) * Math.sin(rotY) + (z - w.z) * Math.cos(rotY) - w.ahead) * cfg.paceSmoothing
      w.time += (dt - w.time) * cfg.paceSmoothing
      // (sideways one steps ahead; between the two, the way one did)
      if (w.ahead < -w.far * ASLANT) w.back = true
      else if (w.ahead > (-w.far * ASLANT) / 2) w.back = false
      const speed = w.time > 0 ? w.far / w.time : 0
      w.x = x
      w.z = z
      // put somewhere else, or walking on the spot
      w.speed = speed > cfg.topSpeed || speed < 0.02 ? undefined : speed
      return w
    }

    // what everyone does with nothing to do
    const idlers = new WeakMap<object, Idler>()
    const around: Around = { indoors: false, night: false, cold: false, rain: false, busy: false }
    const lookAround = () => {
      const { hour, season } = api.time
      const sky = api.services.find('weather:forecast')
      const falls = sky?.current()?.precipitation
      const degrees = sky?.temperature()
      around.indoors = api.interiors.current !== null
      around.night = hour >= cfg.yawnFrom || hour < cfg.yawnTo
      around.rain = falls === 'rain'
      around.cold = falls === 'snow' || (degrees === undefined || degrees === null ? season === 'winter' : degrees < cfg.coldBelow)
    }
    let lookIn = 0
    /** Whose turn it is, and whether their body has a move (one question for everyone, every frame). */
    let body: SkinnedAnim
    const can = (move: string) => body.has(move)
    const idleAbout = (e: object, seed: number, clips: SkinnedAnim, still: boolean, dt: number) => {
      let one = idlers.get(e)
      if (!one) idlers.set(e, (one = new Idler(seededRandom(seed * 7919 + 17))))
      if (!still) {
        const was = one.busy()
        if (was) clips.rest(was)
        return
      }
      around.busy = clips.holding
      body = clips
      const move = one.stand(dt, cfg, around, can, habits.get(e))
      if (move) clips.once(move)
    }

    // whom the player came up to, and when that last gladdened them
    const greeted = new WeakMap<object, { near: boolean; at: number }>()
    const greet = (e: object, clips: SkinnedAnim, near: boolean) => {
      let g = greeted.get(e)
      if (!g) greeted.set(e, (g = { near: false, at: -Infinity }))
      if (near && !g.near && time - g.at >= cfg.greetEvery) {
        g.at = time
        clips.glad(1)
      }
      g.near = near
    }

    const playerAt = (): Point | null => {
      const player = api.entities.player()
      return player?.view?.position ?? player?.transform ?? null
    }
    /** Eyes on what they were told to follow, or else on `other`: glances go no further than one can see (`glanceToward`). */
    const lookFrom = (e: object, clips: SkinnedAnim, other: Point | null) => {
      const told = gazes.get(e)
      clips.gaze(told === undefined ? other : told)
    }
    /** Whoever is nearest to the player: as of the last frame (the player glances at them as they do at the player), and so far in this one. */
    let company: Seen | null = null
    let nearer: Seen | null = null
    let nearest = Infinity
    /** A wall or a house stands between those two (as of the last look). */
    let hidden = false
    let wallIn = 0
    const wallBetween = (a: Point, b: Point): boolean => {
      const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / FEEL)
      for (let i = 1; i < n; i++) {
        const x = Math.floor(a.x + ((b.x - a.x) * i) / n)
        const y = a.y + ((b.y - a.y) * i) / n + FACE
        const z = Math.floor(a.z + ((b.z - a.z) * i) / n)
        if (api.world.isSolid(x, Math.floor(y), z)) return true
        const high = api.world.blockerAt(x, z)?.blocker?.h ?? 0
        if (high > THING && y < api.world.surfaceY(x, z) + high) return true
      }
      return false
    }
    /** `e`, seen as `body`, is in the picture with the player. */
    const meet = (e: object, body: Seen, clips: SkinnedAnim, focus: Point) => {
      const d = (body.position.x - focus.x) ** 2 + (body.position.z - focus.z) ** 2
      if (d < nearest) ((nearest = d), (nearer = body))
      greet(e, clips, d < cfg.greetNear ** 2)
    }

    // what a tool hits is felt in the arms (the item itself kicks back in the hand by the same `recoil`)
    const tools = api.registry('interactions')
    const items = api.registry('items')
    api.events.on('interaction:performed', ({ id, ctx }) => {
      const recoil = ctx.held && (ctx.button ?? 'primary') === 'primary' ? items.get(ctx.held)?.held?.recoil : undefined
      const def = tools.get(id)
      if (recoil && def?.tool && !def.idle && ctx.actor.view) api.render.models.skinned(ctx.actor.view)?.jar(recoil * cfg.hitShake, cfg.hitStop)
    })

    let time = 0
    const bipeds = api.entities.query('biped', 'view')
    api.systems.add({
      id: 'biped',
      phase: 'render',
      run: ({ dt }) => {
        time += dt
        // (now and then: it does not change from frame to frame)
        if ((lookIn -= dt) <= 0) {
          lookIn = 1
          lookAround()
        }
        const held = api.control.locked || api.ui.modalOpen.value
        const player = api.entities.player()
        const focus = playerAt()
        const met = company?.visible && !hidden ? company.position : null
        for (const e of bipeds) {
          const b = e.biped
          // a skinned character plays its own clips: idle, walk or run by its speed, actions it has a clip for
          const clips = api.render.models.skinned(e.view)
          const pose = poses.get(e)
          if (clips) {
            lookFrom(e, clips, e === player ? met : focus)
            if (e !== player && focus && e.view.visible) meet(e, e.view, clips, focus)
            if (!pose || !clips.loop(pose)) {
              const w = b.speed > 0 ? goes(e.view, e.transform?.rotY ?? 0, dt) : null
              clips.gait(b.speed, w?.speed, w?.back)
            }
            clips.grab(!!b.grip, b.grip === 'pull')
            const act = b.action
            idleAbout(e, e.uid ?? 0, clips, !act && !pose && !b.grip && b.speed < 0.02 && !held && e.view.visible, dt)
            if (act) {
              const seated = pose && SEATED[act.name]
              const move = seated && clips.has(seated) ? seated : act.name
              const own = clips.seconds(move)
              const lasts = act.duration ?? own ?? LASTS[act.name]
              if (act.t === 0) {
                clips.once(move, own ? own / lasts : 1)
                // (out of the picture it would be glad when one next looks)
                if (GLADLY.has(act.name) && e.view.visible) clips.glad(1)
              }
              act.t += dt
              if (act.t >= lasts) {
                b.action = null
                clips.rest(move)
              }
            }
            continue
          }
          const moving = Math.min(1.5, Math.max(0, b.speed))
          b.blend = (b.blend ?? 0) + ((moving > 0.05 ? 1 : 0) - (b.blend ?? 0)) * Math.min(1, cfg.blendSpeed * dt)
          const back = b.grip === 'pull' || (moving > 0.05 && goes(e.view, e.transform?.rotY ?? 0, dt).back)
          b.phase = ((b.phase ?? 0) + (back ? -1 : 1) * dt * cfg.stride * Math.max(0.35, moving) * (moving > 0.05 ? 1 : 0)) % (Math.PI * 2)
          const k = b.blend
          const s = Math.sin(b.phase)
          const p = partsOf(e)
          const swing = Math.min(1.3, 0.75 + moving * 0.35)
          const uid = e.uid ?? 0
          const idle = 1 - k
          const holding = !!p.armR?.obj.getObjectByName?.('held')
          const sway = Math.sin(time * 1.15 + uid * 1.7) * cfg.idleSway * idle
          const out = cfg.armRest * (1 - k * 0.45)
          if (p.legL) p.legL.obj.rotation.x = s * cfg.legSwing * k * swing
          if (p.legR) p.legR.obj.rotation.x = -s * cfg.legSwing * k * swing
          if (p.armL) {
            p.armL.obj.rotation.x = -s * cfg.armSwing * k * swing - cfg.armForward * idle
            p.armL.obj.rotation.z = -out - sway * 0.5
          }
          if (p.armR) {
            const carry = holding ? cfg.holdBend : cfg.armForward * idle
            const rSwing = holding ? cfg.armSwing * 0.45 : cfg.armSwing
            p.armR.obj.rotation.x = s * rSwing * k * swing - carry
            p.armR.obj.rotation.z = out * (holding ? 0.65 : 1) - sway * 0.5
          }
          if (b.grip) {
            if (p.armL) p.armL.obj.rotation.x = -cfg.gripReach
            if (p.armR) p.armR.obj.rotation.x = -cfg.gripReach
          }
          if (pose) {
            // sitting: the legs out in front; at the oars both arms reach and pull, the body with them
            const seat = cfg.seat
            if (p.legL) p.legL.obj.rotation.x = -seat.legs
            if (p.legR) p.legR.obj.rotation.x = -seat.legs
            if (pose === 'rowing') {
              const stroke = Math.sin(time * seat.strokes * Math.PI * 2)
              if (p.armL) p.armL.obj.rotation.x = -seat.reach + stroke * seat.pull
              if (p.armR) p.armR.obj.rotation.x = -seat.reach + stroke * seat.pull
            }
            if (pose === 'seatedWave' && p.armR) {
              p.armR.obj.rotation.x = -seat.waveArm
              p.armR.obj.rotation.z = Math.sin(time * 16) * 0.35
            }
          }
          const breath = Math.sin(time * 2.2 + uid) * cfg.breathe * idle
          if (p.body) {
            p.body.obj.position.y = p.body.restY + Math.abs(Math.cos(b.phase)) * cfg.bob * k + breath
            p.body.obj.rotation.x = 0.03 * k
            p.body.obj.rotation.z = sway
          }
          if (p.head) {
            p.head.obj.rotation.z = Math.sin(b.phase) * 0.06 * k + Math.sin(time * 0.9 + uid) * 0.035 * idle - sway * 0.4
            p.head.obj.rotation.x = Math.sin(time * 1.3 + uid * 0.5) * 0.025 * idle
          }
          // Secondary spring-damper inertia on tail, scarf (neck) and backpack/satchel (bag) (F16)
          if (p.springs && (p.tail || p.neck || p.bag)) {
            const sp = p.springs
            const yawNow = e.transform?.rotY ?? sp.lastYaw
            const turnVel = dt > 1e-4 ? angleDelta(sp.lastYaw, yawNow) / Math.max(dt, 1 / 120) : 0
            sp.lastYaw = yawNow
            const tailWag = Math.sin(time * (2.6 + moving * 2.2) + uid * 2.1) * (0.09 + 0.16 * k)
            const tailLagY = stepSpring(sp.tailY, -turnVel * 0.16 + tailWag, 38, 7.5, dt, 0.55)
            const tailLagX = stepSpring(sp.tailX, -0.14 * k + Math.cos(b.phase * 2) * 0.06 * k, 42, 8.5, dt, 0.35)
            const bounce = stepSpring(sp.bounce, Math.abs(Math.cos(b.phase)) * cfg.bob * 0.45 * k, 58, 9.5, dt, 0.6)
            if (p.tail) {
              p.tail.obj.rotation.y = tailLagY
              p.tail.obj.rotation.x = tailLagX
            }
            if (p.neck) {
              p.neck.obj.rotation.x = bounce * 0.18 + 0.04 * k
              p.neck.obj.rotation.z = tailLagY * 0.16
            }
            if (p.bag) {
              p.bag.obj.position.y = p.bag.restY + bounce * 0.35
              p.bag.obj.rotation.x = bounce * 0.22
            }
          }

          // One-shot actions layered on top.
          const act = b.action
          if (act) {
            const dur = act.duration ?? LASTS[act.name]
            act.t += dt
            const f = Math.min(1, act.t / dur)
            const arc = Math.sin(f * Math.PI)
            if ((act.name === 'swing' || act.name === 'chop' || act.name === 'dig' || act.name === 'water') && p.armR) {
              // raise the tool, then chop down and forward
              p.armR.obj.rotation.x = f < 0.35 ? -2.4 * (f / 0.35) : -2.4 + 3.2 * ((f - 0.35) / 0.65)
              if (f > 0.85) p.armR.obj.rotation.x *= 1 - (f - 0.85) / 0.15
              if (p.body) p.body.obj.rotation.x = arc * 0.12
            }
            if (act.name === 'pickup') {
              if (p.body) p.body.obj.rotation.x = arc * 0.45
              if (p.armL) p.armL.obj.rotation.x = -arc * 0.9
              if (p.armR) p.armR.obj.rotation.x = -arc * 0.9
              if (p.head) p.head.obj.rotation.x = arc * 0.2
            }
            // in and out smoothly, whatever happens in between
            const ease = Math.min(1, f / 0.2, (1 - f) / 0.2)
            if (act.name === 'wave' && p.armR) {
              p.armR.obj.rotation.x = -2.7 * ease
              p.armR.obj.rotation.z = Math.sin(act.t * 16) * 0.35 * ease
            }
            if (act.name === 'cheer') {
              if (p.armL) p.armL.obj.rotation.x = -2.8 * ease
              if (p.armR) p.armR.obj.rotation.x = -2.8 * ease
              if (p.body) p.body.obj.position.y += Math.abs(Math.sin(f * Math.PI * 2)) * 2.2
            }
            if (act.name === 'clap') {
              const beat = Math.sin(act.t * 22) * 0.3 * ease
              if (p.armL) ((p.armL.obj.rotation.x = -1.3 * ease), (p.armL.obj.rotation.z = beat))
              if (p.armR) ((p.armR.obj.rotation.x = -1.3 * ease), (p.armR.obj.rotation.z = -beat))
            }
            if (act.name === 'present') {
              // what was just received, held up high in both hands (a little hop as it goes up)
              const up = Math.min(1, f / 0.15, (1 - f) / 0.15)
              if (p.armL) ((p.armL.obj.rotation.x = -2.9 * up), (p.armL.obj.rotation.z = -0.25 * up))
              if (p.armR) ((p.armR.obj.rotation.x = -2.9 * up), (p.armR.obj.rotation.z = 0.25 * up))
              if (p.body && f < 0.2) p.body.obj.position.y += Math.sin((f / 0.2) * Math.PI) * 1.6
              if (p.head) p.head.obj.rotation.x = -0.18 * up
            }
            if (act.name === 'point' && p.armR) {
              p.armR.obj.rotation.x = -1.75 * ease
              if (p.head) p.head.obj.rotation.x = -0.1 * ease
            }
            if (act.name === 'row') {
              // oars: both arms pull together, the body leans with them
              const stroke = Math.sin(act.t * 3.2)
              if (p.armL) p.armL.obj.rotation.x = (-1.1 + stroke * 0.6) * ease
              if (p.armR) p.armR.obj.rotation.x = (-1.1 + stroke * 0.6) * ease
              if (p.body) p.body.obj.rotation.x = -stroke * 0.1 * ease
            }
            if (act.name === 'nod' && p.head) p.head.obj.rotation.x = Math.sin(f * Math.PI * 4) * 0.22 * ease
            if (act.name === 'sad') {
              if (p.head) p.head.obj.rotation.x = 0.4 * ease
              if (p.body) p.body.obj.rotation.x = 0.12 * ease
            }
            if (f >= 1) b.action = null
          }
        }
        // (the things of a room were met before this frame's entities; whoever is met no more is held no more)
        if (nearer !== company || (wallIn -= dt) <= 0) {
          wallIn = cfg.wallEvery
          hidden = !!nearer && !!focus && nearest < SEEN * SEEN && wallBetween(focus, nearer.position)
        }
        company = nearer
        nearer = null
        nearest = Infinity
      },
    })
  },
})
