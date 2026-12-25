/**
 * Little scenes from data: characters talk (lines typed out with their voices and faces, close-ups
 * through `cutscene`), ask, walk, wave, wait — and now and then hand the controls back for a small
 * lesson ("walk over to me"), with a card that says what to do and which keys do it on this device.
 *
 * Scripts live in the `scenes:scripts` registry (`content/<pack>/scenes.scripts.json5`, see
 * `script.ts`). A plugin plays one with `scenes:play` and casts it: who plays whom, the named spots
 * walks go to, what its `run` steps do and its own tasks. Common tasks are in `scenes:tasks`.
 * While a scene plays the player's controls are taken (`player:control`) and the HUD steps aside.
 */
import {
  registerStrings,
  definePlugin,
  signal,
  t,
  ui,
  useEffect,
  voiceBlip,
  z,
  type Entity,
  type PluginApi,
  type RegistryEntry,
  type Services,
  type Signal,
} from '@sdk'
import { ScriptSchema, SceneRunner, checkScript, fill, forDevice, kindOf, textFor, type Cast, type Script, type Step } from './script'

registerStrings('en', {
  Пропустить: 'Skip',
  Дальше: 'Next',
  'Получилось!': 'You did it!',
})

type Obj = InstanceType<PluginApi['render']['three']['Object3D']>
/** Someone in a scene: an entity, or a rig a plugin placed itself (the shopkeeper). */
export type Target = Entity | Obj

export interface TaskContext {
  api: PluginApi
  player: Entity
  /** The cast member the step names (`who`), if any. */
  who: Target | null
  /** Notes a task keeps between checks (reset for each task step). */
  mem: Record<string, number>
  /** Seconds since the last check. */
  dt: number
}

/** Something the player does by themselves during a scene. */
export interface SceneTask {
  /** Called once when the task starts (note where things are). */
  start?(ctx: TaskContext): void
  /** Done yet? Checked every frame. */
  check(ctx: TaskContext): boolean
}

export interface SceneTaskEntry extends RegistryEntry, SceneTask {}

export interface PlayOptions {
  /** Who plays whom (cast keys of the script); `player` is always the player. */
  actors?: Record<string, Target>
  /** Named cells for walks and looks. */
  spots?: Record<string, { x: number; z: number }>
  /** What the script's `run` steps do; a promise makes the scene wait for it. */
  actions?: Record<string, () => void | Promise<void>>
  /** Tasks of this scene only (besides the `scenes:tasks` registry). */
  tasks?: Record<string, SceneTask>
  /** Names for lines: `{player}` and `{island}` are always there. */
  vars?: Record<string, string>
  /** The player may skip the scene (default true). */
  skippable?: boolean
}

export interface Scenes {
  /**
   * Play a script; resolves when it ends (`skipped`: the player skipped it, or another scene took its place). A scene
   * playing now is skipped, and this one begins when that one is over; several asked for at once play one by one.
   * If the plugins are unloaded meanwhile (another island is loaded), it never resolves.
   */
  play(id: string, opts?: PlayOptions): Promise<{ skipped: boolean }>
  /** Id of the scene playing now (null: none). */
  readonly current: Signal<string | null>
  /** The scene playing now is being skipped: a long `run` action should wrap up at once. */
  readonly skipping: boolean
  skip(): void
}

/** Someone who comes when a scene has a part for them and nobody plays it. */
export interface SceneActorEntry extends RegistryEntry {
  /** The cast key they answer to. */
  role: string
  come(): Promise<Target | null>
}

declare module '@sdk' {
  interface Registries {
    'scenes:actors': SceneActorEntry
    'scenes:scripts': Script
    'scenes:tasks': SceneTaskEntry
  }
  interface Services {
    'scenes:play': Scenes
  }
  interface GameEvents {
    /** A scene started / ended (`skipped` when the player skipped it). */
    'scenes:started': { id: string }
    'scenes:ended': { id: string; skipped: boolean }
    /** The player did what a scene asked (a task id). */
    'scenes:taskDone': { scene: string; task: string }
  }
}

const Config = z.object({
  /** Pace of cast members walking in a scene (blocks/s). */
  walkSpeed: z.number().min(0.3).max(8).default(2.2).meta({ label: 'walk speed', step: 0.1 }),
  /** Walking pace of the rig (biped speed 1 = this many blocks/s). */
  bipedPace: z.number().min(0.3).max(8).default(2.4).meta({ label: 'biped pace', step: 0.1 }),
  /** How close a walk gets before it counts as there (blocks). */
  arrive: z.number().min(0.02).max(1).default(0.08).meta({ step: 0.01 }),
  /** Walking up to someone stops this far from them (blocks), not on top of them: room to talk. */
  standOff: z.number().min(0.6).max(4).default(1.35).meta({ label: 'stand off', step: 0.05 }),
  /** A rig's gesture: how long (s), how high a hop (blocks), how deep a bow (radians). */
  gestureSeconds: z.number().min(0.1).max(5).default(0.9).meta({ label: 'gesture (s)', step: 0.05 }),
  gestureHop: z.number().min(0).max(1).default(0.14).meta({ label: 'gesture hop', step: 0.01 }),
  gestureTilt: z.number().min(0).max(1).default(0.16).meta({ label: 'gesture bow', step: 0.01 }),
  /** Seconds a done task waits before the scene goes on (the player sees it worked). */
  taskPause: z.number().min(0).max(3).default(0.6).meta({ label: 'pause after a task (s)', step: 0.05 }),
  /** Tasks: blocks walked, seconds running or sneaking, zoom change, distance that counts as "next to". */
  walkDistance: z.number().min(0.5).max(20).default(3).meta({ label: 'task: walk (blocks)', step: 0.5 }),
  gaitSeconds: z.number().min(0.1).max(5).default(0.7).meta({ label: 'task: run / sneak (s)', step: 0.1 }),
  zoomChange: z.number().min(1.01).max(3).default(1.2).meta({ label: 'task: zoom change (×)', step: 0.01 }),
  nearDistance: z.number().min(0.5).max(6).default(1.9).meta({ label: 'task: near (blocks)', step: 0.1 }),
})

interface Line {
  speaker: string
  text: string
  cast: Cast
  ask: Array<{ label: string; goto?: string }>
  /** The line was answered (with the answer's jump). */
  answer: (goto?: string) => void
}

interface Hint {
  text: string
  keys: string[]
  done: boolean
}

export default definePlugin({
  id: 'scenes',
  version: '0.1.0',
  description: 'Сценки: диалоги, ходьба, жесты и маленькие уроки — по сценариям из данных',
  dependsOn: ['player'],
  optionalDependsOn: ['cutscene', 'emotes', 'faces'],

  setup(api) {
    const cfg = api.config.define(Config)
    const scripts = api.createRegistry<Script>('scenes:scripts', ScriptSchema)
    const tasks = api.createRegistry<SceneTaskEntry>('scenes:tasks')
    const comers = api.createRegistry<SceneActorEntry>('scenes:actors')
    scripts.onChange(() => {
      for (const s of scripts.all()) for (const p of checkScript(s)) api.log.warn(`scene ${s.id}: ${p}`)
    })

    const current = signal<string | null>(null)
    const line = signal<Line | null>(null)
    const hint = signal<Hint | null>(null)
    const skippable = signal(true)
    let skipped = false
    /** Skipped meanwhile (set from the button, while the scene awaits). */
    const wasSkipped = () => skipped

    const cutscene = () => api.services.find('cutscene:talk') ?? null
    const control = () => api.services.get('player:control')
    const player = (): Entity | undefined => api.entities.player()
    const isObj = (t: Target): t is Obj => (t as Obj).isObject3D === true
    const posOf = (t: Target): { x: number; z: number } | null => {
      if (isObj(t)) return { x: t.position.x, z: t.position.z }
      return t.transform ? { x: t.transform.x, z: t.transform.z } : null
    }

    // --- waiting: everything a scene waits for is checked once a frame ------------------------------
    const waits = new Set<{ until: (dt: number) => boolean; done: () => void }>()
    const waitUntil = (until: (dt: number) => boolean) =>
      new Promise<void>((done) => {
        if (skipped) return done()
        waits.add({ until, done })
      })
    const sleep = (seconds: number) => {
      let left = seconds
      return waitUntil((dt) => (left -= dt) <= 0)
    }
    const releaseWaits = () => {
      for (const w of waits) w.done()
      waits.clear()
    }

    // --- cast members walking -----------------------------------------------------------------------
    const walkers = new Map<Target, { x: number; z: number; speed: number }>()
    api.systems.add({
      id: 'scene',
      phase: 'frame',
      run: ({ dt }) => {
        for (const [t, w] of walkers) {
          const p = posOf(t)
          if (!p) {
            walkers.delete(t)
            continue
          }
          const dx = w.x - p.x
          const dz = w.z - p.z
          const d = Math.hypot(dx, dz)
          const step = Math.min(d, w.speed * dt)
          const nx = p.x + (dx / (d || 1)) * step
          const nz = p.z + (dz / (d || 1)) * step
          const rot = Math.atan2(dx, dz)
          if (isObj(t)) {
            t.position.x = nx
            t.position.z = nz
            if (d > 0.05) t.rotation.y = turnTo(t.rotation.y, rot, dt)
          } else {
            const tr = t.transform!
            tr.x = nx
            tr.z = nz
            tr.y = api.walk.floorAt(nx, nz)
            if (d > 0.05) tr.rotY = turnTo(tr.rotY, rot, dt)
            if (t.biped) t.biped.speed = d > cfg.arrive ? w.speed / cfg.bipedPace : 0
          }
          if (d <= cfg.arrive) walkers.delete(t)
        }
        for (const w of [...waits]) {
          if (w.until(dt)) {
            waits.delete(w)
            w.done()
          }
        }
      },
    })

    // --- gestures of someone who is only a rig (the shopkeeper): the whole of them moves --------------
    const gestures = new Map<Obj, { anim: string; t: number; y: number; tilt: number }>()
    api.systems.add({
      id: 'gesture',
      phase: 'render',
      after: ['characters:biped'], // over whoever else moves them (they say `before: ['scenes:gesture']`)
      run: ({ dt }) => {
        for (const [o, g] of gestures) {
          // what the last frame added is taken off first
          o.position.y -= g.y
          o.rotation.x -= g.tilt
          g.t += dt
          const f = Math.min(1, g.t / cfg.gestureSeconds)
          const arc = Math.sin(f * Math.PI)
          g.y = g.anim === 'nod' || g.anim === 'sad' ? 0 : Math.abs(Math.sin(f * Math.PI * 2)) * cfg.gestureHop * arc
          g.tilt = (g.anim === 'nod' ? Math.abs(Math.sin(f * Math.PI * 2)) : arc) * cfg.gestureTilt
          o.position.y += g.y
          o.rotation.x += g.tilt
          if (f >= 1) {
            o.position.y -= g.y
            o.rotation.x -= g.tilt
            gestures.delete(o)
          }
        }
      },
    })

    // --- the scene ---------------------------------------------------------------------------------
    /** The end of the last scene asked for: the next one begins after it. */
    let last: Promise<unknown> = Promise.resolve()
    /** The scene playing now no longer waits for its `run` action. */
    let letGo = () => {}
    let gone = false
    /** One scene at a time: the one playing is skipped, and the next begins once it has given everything back. */
    const play = (id: string, opts: PlayOptions = {}): Promise<{ skipped: boolean }> => {
      if (!scripts.get(id) || !player()) return perform(id, opts)
      skip()
      // (asked for by an action of the scene's own, it would wait for the action, and the action for the new scene)
      letGo()
      const playing = last.then(() => perform(id, opts))
      last = playing.catch(() => undefined)
      return playing
    }
    const perform = async (id: string, opts: PlayOptions): Promise<{ skipped: boolean }> => {
      const script = scripts.get(id)
      const pl = player()
      if (gone) return new Promise(() => {}) // (it waited its turn on an island that is left: see the end)
      if (!script || !pl) {
        api.log.warn(`no scene "${id}" (or no player)`)
        return { skipped: true }
      }
      current.value = id
      skippable.value = opts.skippable !== false
      skipped = false
      api.events.emit('scenes:started', { id })
      const actors: Record<string, Target> = { ...opts.actors, player: pl }
      lastPartner = null
      const vars = { player: api.session.player || t('друг'), island: api.session.name, ...opts.vars }
      // the scene has the player from its first step to its last; the stage (no controls, no HUD) lets go for a task
      const playing = api.control.hold('scenes:play')
      const stage = () => api.control.hold('scenes:stage', { controls: true, hideHud: true })
      let unlock = stage()
      const runner = new SceneRunner(script.steps)
      try {
        // nobody is a voice out of nowhere: who has lines and isn't here comes first
        for (const key of Object.keys(script.cast)) {
          const comer = comers.all().find((c) => c.role === key)
          if (actors[key] || !comer || !script.steps.some((s) => s.say === key)) continue
          let came = false
          let who: Target | null = null
          void comer
            .come()
            .catch(() => null)
            .then((t) => {
              who = t
              came = true
            })
          await waitUntil(() => came)
          if (who) actors[key] = who
        }
        while (!runner.done && !wasSkipped()) {
          const s = runner.step!
          if (!forDevice(s, api.input.device.value)) {
            runner.next()
            continue
          }
          switch (kindOf(s)) {
            case 'say': {
              // a line filled from an empty variable ("nothing more to say today") is passed over
              if (!lineOf(s, vars).trim()) {
                runner.next()
                break
              }
              runner.next(await say(script, s, actors, vars))
              break
            }
            case 'task': {
              cutscene()?.end()
              unlock()
              // done: whatever they were still walking up to do would cut into the scene
              await task(id, s, actors, opts.tasks?.[s.task!] ?? tasks.get(s.task!), pl, () => {
                control().stop()
                unlock = stage()
              })
              if (wasSkipped()) break
              runner.next()
              break
            }
            case 'walk': {
              await walk(s, actors, opts.spots ?? {})
              runner.next()
              break
            }
            case 'face': {
              const who = actors[s.face!]
              const at = actors[s.at!] ? posOf(actors[s.at!]!) : (opts.spots?.[s.at!] ?? null)
              const p = who && posOf(who)
              if (who && at && p) {
                const rot = Math.atan2(at.x - p.x, at.z - p.z)
                if (isObj(who)) who.rotation.y = rot
                else if (who.transform) who.transform.rotY = rot
              }
              runner.next()
              break
            }
            case 'emote': {
              const who = actors[s.emote!]
              if (who && !isObj(who)) api.services.find('emotes:show')?.show(who, s.id!)
              runner.next()
              break
            }
            case 'act': {
              const who = actors[s.act!]
              if (who && isObj(who) && api.render.models.skinned(who)?.once(s.anim!)) {
                // a skinned one has moves of its own
              } else if (who && isObj(who)) gestures.set(who, { anim: s.anim!, t: 0, y: 0, tilt: 0 })
              else if (who && !isObj(who) && who.biped) who.biped.action = { name: s.anim as never, t: 0 }
              runner.next()
              break
            }
            case 'wait': {
              await sleep(s.wait!)
              runner.next()
              break
            }
            case 'run': {
              const action = opts.actions?.[s.run!]
              if (!action) api.log.warn(`scene ${id}: nothing to run for "${s.run}"`)
              else await Promise.race([new Promise<void>((done) => (letGo = done)), action()])
              runner.next()
              break
            }
            default:
              runner.next()
          }
        }
      } catch (e) {
        api.log.error(`scene ${id} failed:`, e)
      } finally {
        unlock()
        line.value = null
        hint.value = null
        for (const t of Object.values(actors)) walkers.delete(t)
        // the player plugin may be gone already (a reload ends the scene)
        const c = api.services.find('player:control') ? control() : null
        if (c?.walking) c.stop()
        cutscene()?.end()
        playing()
        current.value = null
        api.events.emit('scenes:ended', { id, skipped })
      }
      // the island it was played on is gone, and its plugins with it: whoever waits here must not go on on the next one
      if (gone) return new Promise(() => {})
      return { skipped }
    }

    /** Whom the player last talked with in this scene (the close-up stays on the two). */
    let lastPartner: Target | null = null
    const firstPartner = (actors: Record<string, Target>): Target | null => {
      for (const [k, t] of Object.entries(actors)) if (k !== 'player') return t
      return null
    }

    /** A line as the player sees it: for this device, translated (a text key or the text itself), names filled in. */
    const keyLabel = (a: string) => api.input.keyLabel(a)
    const lineOf = (s: Step, vars: Readonly<Record<string, string>>) => fill(t(textFor(s, api.input.device.value)), vars, keyLabel)

    const say = (script: Script, s: Step, actors: Record<string, Target>, vars: Record<string, string>) =>
      new Promise<string | undefined>((resolve) => {
        if (skipped) return resolve(undefined)
        const cast = script.cast[s.say!] ?? { name: s.say === 'player' ? vars.player! : s.say!, voice: 420, speed: 0.028 }
        const who = actors[s.say!]
        // a close-up of the two: the one speaking, or (when the player speaks) whom they answer
        const partner = s.say !== 'player' ? who : (lastPartner ?? firstPartner(actors))
        if (partner) {
          cutscene()?.begin(partner)
          lastPartner = partner
        }
        const text = lineOf(s, vars)
        let answered = false
        const answer = (goto?: string) => {
          if (answered) return
          answered = true
          api.audio.play('ui:click')
          line.value = null
          resolve(goto)
        }
        const name = s.say === 'player' && !script.cast.player ? vars.player! : fill(t(cast.name), vars, keyLabel)
        const ask = (s.ask ?? []).map((c) => ({ ...c, label: fill(t(c.label), vars, keyLabel) }))
        line.value = { speaker: cast.title ? `${name}, ${t(cast.title)}` : name, text, cast, ask, answer }
        // skipping the scene answers too
        void waitUntil(() => answered).then(() => answer(undefined))
      })

    const task = async (scene: string, s: Step, actors: Record<string, Target>, def: SceneTask | undefined, pl: Entity, handsOff: () => void) => {
      if (!def) {
        api.log.warn(`scene ${scene}: no task "${s.task}"`)
        return handsOff()
      }
      const ctx: TaskContext = { api, player: pl, who: s.who ? (actors[s.who] ?? null) : null, mem: {}, dt: 0 }
      def.start?.(ctx)
      hint.value = {
        text: lineOf(s, { player: api.session.player, island: api.session.name }),
        keys: s.keys ?? [],
        done: false,
      }
      await waitUntil((dt) => {
        ctx.dt = dt
        return !api.ui.modalOpen.value && def.check(ctx)
      })
      if (skipped) return
      handsOff()
      api.audio.play('ui:pop')
      const t = pl.transform
      if (t) api.fx.burst('core:sparkle', { x: t.x, y: t.y + 1.2, z: t.z }, { amount: 0.6 })
      api.events.emit('scenes:taskDone', { scene, task: s.task! })
      hint.value = { ...hint.value!, done: true }
      await sleep(cfg.taskPause)
      hint.value = null
    }

    const walk = async (s: Step, actors: Record<string, Target>, spots: Record<string, { x: number; z: number }>) => {
      const who = actors[s.walk!]
      const toActor = !spots[s.to!] && actors[s.to!] ? posOf(actors[s.to!]!) : null
      const from = who ? posOf(who) : null
      let to = spots[s.to!] ?? toActor
      if (!who || !to || !from) return
      if (toActor) {
        // up to someone: stop short of them, on the side one comes from
        const dx = from.x - toActor.x
        const dz = from.z - toActor.z
        const d = Math.hypot(dx, dz)
        if (d <= cfg.standOff) return
        to = { x: toActor.x + (dx / d) * cfg.standOff, z: toActor.z + (dz / d) * cfg.standOff }
      }
      const speed = s.gait === 'run' ? cfg.walkSpeed * 1.8 : s.gait === 'sneak' ? cfg.walkSpeed * 0.5 : cfg.walkSpeed
      if (s.walk === 'player') {
        if (!control().walkTo(Math.floor(to.x), Math.floor(to.z), { gait: s.gait ?? 'walk' })) return
        await waitUntil(() => !api.services.find('player:control') || !control().walking)
        return
      }
      walkers.set(who, { x: to.x, z: to.z, speed })
      await waitUntil(() => !walkers.has(who))
    }

    const skip = () => {
      if (!current.value) return
      skipped = true
      line.value = null
      hint.value = null
      releaseWaits()
    }

    const service: Scenes = {
      play,
      current,
      skip,
      get skipping() {
        return skipped && current.value !== null
      },
    }
    api.services.provide('scenes:play', service)
    api.onDispose(() => {
      gone = true
      skip()
    })

    // the use key goes on to the next line (or shows the whole line while it types)
    let typing = false
    api.input.on('player:use', () => {
      const l = line.value
      if (!l || api.ui.modalOpen.value) return
      if (typing) document.querySelector<HTMLElement>('.cl-scene .cl-dialogue')?.click()
      else if (!l.ask.length) l.answer()
    })
    // the first-days card waits while a scene teaches

    // common tasks
    const moved = (ctx: TaskContext) => {
      const p = ctx.player.player
      return !!p && Math.hypot(p.vx, p.vz) > 0.3
    }
    const builtIn: SceneTaskEntry[] = [
      {
        id: 'scenes:walk',
        start: ({ player: p, mem }) => ((mem.x = p.transform!.x), (mem.z = p.transform!.z)),
        check: ({ player: p, mem }) => Math.hypot(p.transform!.x - mem.x!, p.transform!.z - mem.z!) >= cfg.walkDistance,
      },
      {
        id: 'scenes:near',
        check: ({ player: p, who }) => {
          const at = who && posOf(who)
          return !!at && Math.hypot(p.transform!.x - at.x, p.transform!.z - at.z) <= cfg.nearDistance
        },
      },
      {
        id: 'scenes:run',
        check: (ctx) => (ctx.mem.t = ctx.player.player?.gait === 'run' && moved(ctx) ? (ctx.mem.t ?? 0) + ctx.dt : 0) >= cfg.gaitSeconds,
      },
      {
        id: 'scenes:sneak',
        check: (ctx) => (ctx.mem.t = ctx.player.player?.gait === 'sneak' && moved(ctx) ? (ctx.mem.t ?? 0) + ctx.dt : 0) >= cfg.gaitSeconds,
      },
      {
        id: 'scenes:turn',
        start: ({ api: a, mem }) => void (mem.q = a.render.camera.quarter),
        check: ({ api: a, mem }) => a.render.camera.quarter !== mem.q,
      },
      {
        id: 'scenes:zoom',
        start: ({ api: a, mem }) => void (mem.z = a.engineConfig.camera.zoom),
        check: ({ api: a, mem }) => {
          const r = a.engineConfig.camera.zoom / mem.z!
          return r >= cfg.zoomChange || r <= 1 / cfg.zoomChange
        },
      },
    ]
    for (const t of builtIn) tasks.register(t)

    api.ui.slot('screen', () => (
      <Overlay api={api} line={line} hint={hint} current={current} skippable={skippable} skip={skip} onTyping={(on) => (typing = on)} />
    ))

    api.commands.register({
      name: 'scene',
      description: 'Сценки: scene <id> — сыграть (актёры — только игрок), scene skip, scene list',
      usage: '<id> | skip | list',
      run: ([a]) => {
        if (a === 'skip') return void skip()
        if (!a || a === 'list') return scripts.ids().join('\n')
        void play(a.includes(':') ? a : `scenes:${a}`)
        return `сценка ${a}`
      },
    })
  },
})

function turnTo(from: number, to: number, dt: number): number {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from))
  return from + d * Math.min(1, dt * 8)
}

const CSS = `
.cl-scene { position: absolute; left: 0; right: 0; margin: 0 auto; bottom: max(18px, env(safe-area-inset-bottom)); width: min(580px, calc(90vw / var(--ui-zoom)));
  pointer-events: auto; animation: cl-rise .24s ease-out; }
.cl-scene-hint { position: absolute; left: 0; right: 0; margin: 0 auto; width: max-content; top: max(18px, env(safe-area-inset-top)); max-width: min(460px, 90vw);
  background: rgba(255, 250, 240, .95); border-radius: 22px; padding: 12px 18px; box-shadow: var(--ui-shadow); display: flex; flex-direction: column;
  gap: 8px; align-items: center; text-align: center; font-weight: 700; font-size: 16px; line-height: 1.35; animation: cl-pop .3s cubic-bezier(.3,1.4,.5,1); }
.cl-scene-hint[data-done] { background: var(--ui-accent); color: #fff; transition: background-color .2s; }
/* toasts come in under the task's card, not over it */
.cl-ui:has(.cl-scene-hint) .cl-toasts { top: calc(max(18px, env(safe-area-inset-top)) + 104px); }
.cl-scene-keys { display: flex; gap: 4px; flex-wrap: wrap; justify-content: center; }
.cl-scene-skip { position: absolute; z-index: 1; right: max(18px, env(safe-area-inset-right)); top: max(16px, env(safe-area-inset-top)); pointer-events: auto;
  border: 0; border-radius: 999px; padding: 8px 14px; background: rgba(30, 20, 30, .45); color: #fff; font: 800 13px var(--ui-font); cursor: pointer; z-index: 2; }
.cl-scene-skip:hover { background: rgba(30, 20, 30, .65); }
.cl-ui[data-touch] .cl-scene-skip { padding: 12px 18px; }
/* a phone held upright: the clock, the map and the phone fill the top (theme.ts) — the task's card goes over the buttons at the
   bottom (toasts stand over it), skipping under the map */
@media (max-width: 560px) and (max-aspect-ratio: 11/10) {
  .cl-scene-hint { top: auto; bottom: calc(var(--cl-bot, 12px) + var(--cl-dock-room, 0px) + 140px); max-width: calc(100vw - 32px); font-size: 15px; padding: 10px 16px; }
  .cl-ui:has(.cl-scene-hint) .cl-toasts { top: auto; bottom: calc(var(--cl-bot, 12px) + var(--cl-dock-room, 0px) + 140px + 112px); }
  .cl-scene-skip { top: calc(var(--cl-row2, 72px) + var(--cl-map-size, 128px) + 28px); }
}
`
/** The page the sheet was put into: once a page. */
let styledIn: Document | null = null
function useStyle(): void {
  if (typeof document === 'undefined' || styledIn === document) return
  styledIn = document
  const s = document.createElement('style')
  s.textContent = CSS
  document.head.appendChild(s)
}

function Overlay(props: {
  api: PluginApi
  line: Signal<Line | null>
  hint: Signal<Hint | null>
  current: Signal<string | null>
  skippable: Signal<boolean>
  skip: () => void
  onTyping: (on: boolean) => void
}) {
  useStyle()
  const { api } = props
  const l = props.line.value
  const h = props.hint.value
  if (!props.current.value) return null
  const scene = api.services.find('cutscene:talk')
  // keys this device has (a touch screen has no WASD: its card says what to do in words)
  const keys =
    h && !h.done && api.input.device.value !== 'touch' ? h.keys.map((k) => (k.includes(':') ? api.input.keyLabel(k) : k)).filter((k) => k !== '—') : []
  return (
    // a line: the gamepad chooses its answers here (what the player does meanwhile, it plays)
    <div style={{ position: 'absolute', inset: 0 }} data-pad-layer={l ? '' : undefined}>
      {props.skippable.value && !api.ui.modalOpen.value && (
        <button class="cl-scene-skip" data-pad-last onClick={props.skip}>
          {t('Пропустить')} ▸▸
        </button>
      )}
      {h && !api.ui.modalOpen.value && (
        <div class="cl-scene-hint" data-done={h.done || undefined}>
          <div>{h.done ? t('Получилось!') + ' ✿' : h.text}</div>
          {keys.length > 0 && (
            <div class="cl-scene-keys">
              {keys.map((k, i) => (
                <ui.Key key={i}>{k}</ui.Key>
              ))}
            </div>
          )}
        </div>
      )}
      {l && !api.ui.modalOpen.value && <Talk api={api} line={l} scene={scene} onTyping={props.onTyping} />}
    </div>
  )
}

function Talk({ api, line, scene, onTyping }: { api: PluginApi; line: Line; scene: Services['cutscene:talk'] | undefined; onTyping: (on: boolean) => void }) {
  // a new line: the box keeps its place, the text starts over
  useEffect(() => () => onTyping(false), [])
  return (
    <div class="cl-scene">
      <ui.Dialogue
        speaker={line.speaker}
        text={line.text}
        typeSpeed={line.cast.speed}
        onBlip={(i, s) => voiceBlip(api, line.cast.voice, i, s)}
        onTyping={(on) => (onTyping(on), scene?.typing(on))}
        onLine={(t) => scene?.line(t)}
      >
        <ui.Choices
          even={line.ask.length > 2}
          items={
            line.ask.length ? line.ask.map((c) => [c.label, () => line.answer(c.goto)] as [string, () => void]) : [[t('Дальше') + ' ▸', () => line.answer()]]
          }
        />
      </ui.Dialogue>
    </div>
  )
}
