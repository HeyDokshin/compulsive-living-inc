/**
 * How characters move (player and everybody else): one with a `biped` component plays its model's own clips — idle, walk
 * or run by its speed, and the actions it has clips for — looks about, and finds something to do when it has nothing to do.
 * Gameplay code only sets `biped.speed` (0 = idle, 1 = walking pace, >1 = running) and starts
 * one-shot actions with `biped.action = { name: 'swing' | 'pickup', t: 0 }`.
 */
import { definePlugin, GLANCE_REACH, seededRandom, WAITS_FOR_BODY, z, type Entity, type SkinnedAnim } from '@sdk'
import { GLADLY } from '@shared/gladly'
import { Idler, type Around, type Habits } from '@shared/idle'

const ACTIONS = ['swing', 'chop', 'dig', 'water', 'pickup', 'wave', 'cheer', 'nod', 'sad', 'clap', 'present', 'point', 'row', 'climb'] as const
export type BipedAction = (typeof ACTIONS)[number]
/** What one keeps doing instead of standing or walking: sitting, sitting and rowing, waving (`L`: with the left hand) or writing. */
export type BipedPose = 'seated' | 'rowing' | 'seatedWave' | 'seatedWaveL' | 'writing'
/** The same move from a seat, where a body has one: a whole body's own would stand it up. */
const SEATED: Partial<Record<BipedAction, string>> = { wave: 'seatedWaveL', nod: 'seatedNod', cheer: 'seatedCheer', clap: 'seatedClap', sad: 'seatedSad' }
/** …and from over a page, with the pen in the hand. */
const WRITING: typeof SEATED = { ...SEATED, nod: 'writingNod' }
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
  /** A gesture asked for while the file of whoever makes it is still on its way waits for it so long (s; the player waits for nothing); one asked of the body itself always waits as long as this is by default. */
  waitForBody: z.number().min(0).max(10).default(WAITS_FOR_BODY).meta({ label: 'gesture waits for a body (s)', step: 0.1 }),
  /** How often it is looked whether a wall is between the player and whoever they glance at (s). */
  wallEvery: z.number().min(0).max(5).default(0.3).meta({ label: 'looks for a wall every (s)', step: 0.1 }),
  /** A tool that hits something: the move stands still so long (seconds) and the arms shake (degrees per unit of the tool's `recoil`). */
  hitStop: z.number().min(0).max(0.3).default(0.055).meta({ label: 'hit stop (s)', step: 0.005 }),
  hitShake: z.number().min(0).max(120).default(45).meta({ label: 'hit shake (°)', step: 1 }),
})

/** One is seen by the top of the face, so high over the feet (blocks): over a counter, not over a wall… */
const FACE = 1.15
/** …and the way there is felt in such steps. */
const FEEL = 0.4
/** What says it is higher than this is a house: furniture says so much whatever its height, and a trunk hides nobody. */
const THING = 2

export default definePlugin({
  id: 'characters',
  version: '0.1.0',
  description: 'Движение персонажей: походка, жесты, взгляд и дела от безделья',
  optionalDependsOn: ['weather'],

  setup(api) {
    const cfg = api.config.define(Config)
    api.placement.mark('biped', 'body')
    api.components.define(
      'biped',
      z.object({
        speed: z.number().default(0),
        grip: z.enum(['push', 'pull']).nullable().optional(),
        action: z
          .object({ name: z.enum(ACTIONS), t: z.number(), duration: z.number().optional() })
          .nullable()
          .optional(),
      }),
      // (where the steps of a rig were)
      { version: 2, migrations: { 1: (old) => (({ phase: _phase, blend: _blend, ...biped }) => biped)(old as Record<string, unknown>) } },
    )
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

    /** The gestures of those who have no body to make them with yet, and the seconds each has waited for it. */
    const waiting = new WeakMap<object, number>()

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
          // it plays its own clips: idle, walk or run by its speed, actions it has a clip for
          const clips = api.render.models.skinned(e.view)
          const pose = poses.get(e)
          const act = b.action
          if (clips) {
            lookFrom(e, clips, e === player ? met : focus)
            if (e !== player && focus && e.view.visible) meet(e, e.view, clips, focus)
            if (!pose || !clips.loop(pose)) {
              const w = b.speed > 0 ? goes(e.view, e.transform?.rotY ?? 0, dt) : null
              clips.gait(b.speed, w?.speed, w?.back)
            }
            clips.grab(!!b.grip, b.grip === 'pull')
            idleAbout(e, e.uid ?? 0, clips, !act && !pose && !b.grip && b.speed < 0.02 && !held && e.view.visible, dt)
          }
          if (!act) continue
          // (a body has moves, one whose file is on its way has none; the player would stand rooted till it comes)
          const bodiless = !!clips && !clips.names.length
          if (bodiless && e !== player && act.t === 0) {
            const waited = (waiting.get(act) ?? 0) + dt
            waiting.set(act, waited)
            if (waited < cfg.waitForBody) continue
          }
          const seated = pose && (pose === 'writing' ? WRITING : SEATED)[act.name]
          const move = seated && clips?.has(seated) ? seated : act.name
          const own = clips?.seconds(move)
          const lasts = act.duration ?? own ?? LASTS[act.name]
          if (act.t === 0 && clips && !bodiless) {
            clips.once(move, own ? own / lasts : 1)
            // (out of the picture it would be glad when one next looks)
            if (GLADLY.has(act.name) && e.view.visible) clips.glad(1)
          }
          act.t += dt
          if (act.t < lasts) continue
          b.action = null
          clips?.rest(move)
        }
        // (the things of a room were met before this frame's entities; whoever is met no more is held no more)
        if (nearer !== company || (wallIn -= dt) <= 0) {
          wallIn = cfg.wallEvery
          hidden = !!nearer && !!focus && nearest < GLANCE_REACH ** 2 && wallBetween(focus, nearer.position)
        }
        company = nearer
        nearer = null
        nearest = Infinity
      },
    })
  },
})
