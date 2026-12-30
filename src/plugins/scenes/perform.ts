/** A performance: the steps of a script (or of several woven into one) one after another, from the first arrival to the last word. */
import { signal, t, type Entity, type PluginApi, type z } from '@sdk'
import type { Place } from '@shared/place'
import { posOf, type SceneCast } from './cast'
import type { Config } from './config'
import type { Hint, Line } from './overlay'
import { SceneRunner, fill, forDevice, kindOf, textFor, type Script, type Step } from './script'
import type { PlayOptions, SceneEnd, SceneTask, Target } from './types'
import { led, type WovenStep } from './weave'

/** A script and all it is played with. */
export interface Act {
  script: Script
  opts: PlayOptions
  /** The camera goes there while its lines are said. */
  place?: Place
}

export interface Performance {
  id: string
  acts: readonly Act[]
  steps: readonly WovenStep[]
}

type Vars = Record<string, string>
type Actors = Record<string, Target>

/** Names every line may have in it. */
export const namesOf = (api: PluginApi): Vars => ({ player: api.session.player || t('друг'), island: api.session.name })

/** One script as it is. */
export const alone = (script: Script, opts: PlayOptions, place?: Place): Performance => ({
  id: script.id,
  acts: [{ script, opts, place }],
  steps: script.steps.map((s) => ({ ...s, part: 0 })),
})

export function setupPerformer(api: PluginApi, cfg: z.infer<typeof Config>, cast: SceneCast) {
  const current = signal<string | null>(null)
  const line = signal<Line | null>(null)
  const hint = signal<Hint | null>(null)
  const skippable = signal(true)
  let skipped = false
  let by: 'skipped' | 'interrupted' = 'skipped'
  /** Skipped meanwhile (set from the button, while the scene awaits). */
  const wasSkipped = () => skipped
  let gone = false
  /** The scene playing now no longer waits for its `run` action. */
  let letGo = () => {}

  const cutscene = () => api.services.find('cutscene:talk') ?? null
  const control = () => api.services.get('player:control')
  const keyLabel = (a: string) => api.input.keyLabel(a)

  // --- waiting: everything a scene waits for is checked once a frame --------------------------------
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
  api.systems.add({
    id: 'scene',
    phase: 'frame',
    run: ({ dt }) => {
      cast.step(dt)
      for (const w of waits) {
        if (w.until(dt)) {
          waits.delete(w)
          w.done()
        }
      }
    },
  })

  /** Whom the player last talked with in this scene (the close-up stays on the two). */
  let lastPartner: Target | null = null
  /** What the camera was sent to look at. */
  let shown: Place | null = null
  const firstPartner = (actors: Actors): Target | null => {
    for (const [k, who] of Object.entries(actors)) if (k !== 'player') return who
    return null
  }

  /** A line as the player sees it: for this device, translated (a text key or the text itself), names filled in. */
  const lineOf = (s: Step, vars: Readonly<Vars>) => fill(t(textFor(s, api.input.device.value)), vars, keyLabel)

  /** Is the player in the same place as `who`? */
  const together = (who: Target): boolean => {
    const me = api.entities.player()?.transform
    const it = posOf(who)
    return !me || !it || api.interiors.roomAt(me.x, me.z) === api.interiors.roomAt(it.x, it.z)
  }

  const say = (act: Act, s: WovenStep, text: string, actors: Actors, vars: Vars) =>
    new Promise<string | undefined>((resolve) => {
      if (skipped) return resolve(undefined)
      const { script } = act
      const part = script.cast[s.say!] ?? { name: s.say === 'player' ? vars.player! : s.say!, voice: 420, speed: 0.028 }
      const as = { ...part, ...act.opts.cast?.[s.say!] }
      const who = actors[s.say!]
      // a close-up of the two: the one speaking, or (when the player speaks) whom they answer
      const partner = s.say !== 'player' ? who : (lastPartner ?? firstPartner(actors))
      // (one of them in a room and the other on the island, after a task done elsewhere: no picture has both)
      if (s.wide) {
        // (the close-up goes, and with it what the camera was shown; whom the player talks with stays)
        if (lastPartner) {
          cutscene()?.end()
          shown = null
        }
      } else {
        if (partner && together(partner)) {
          cutscene()?.begin(partner)
          lastPartner = partner
        } else if (lastPartner) {
          cutscene()?.end()
          lastPartner = null
        }
        const place = s.link ? null : (act.place ?? null)
        if (place !== shown) cutscene()?.show((shown = place))
      }
      let answered = false
      const answer = (goto?: string) => {
        if (answered) return
        answered = true
        api.audio.play('ui:click')
        line.value = null
        resolve(goto)
      }
      const name = s.say === 'player' && !script.cast.player ? vars.player! : fill(t(as.name), vars, keyLabel)
      const ask = (s.ask ?? []).map((c) => ({ ...c, label: fill(t(c.label), vars, keyLabel) }))
      line.value = { who, speaker: as.title ? `${name}, ${t(as.title)}` : name, text, cast: as, ask, answer }
      // skipping the scene answers too
      void waitUntil(() => answered).then(() => answer(undefined))
    })

  const task = async (scene: string, s: Step, actors: Actors, def: SceneTask | undefined, pl: Entity, vars: Vars, handsOff: () => void) => {
    if (!def) {
      api.log.warn(`scene ${scene}: no task "${s.task}"`)
      return handsOff()
    }
    const ctx = { api, player: pl, who: s.who ? (actors[s.who] ?? null) : null, mem: {}, dt: 0 }
    def.start?.(ctx)
    hint.value = { text: lineOf(s, vars), keys: s.keys ?? [], done: false }
    await waitUntil((dt) => {
      ctx.dt = dt
      return !api.ui.modalOpen.value && def.check(ctx)
    })
    if (skipped) return
    handsOff()
    api.audio.play('ui:pop')
    const at = pl.transform
    if (at) api.fx.burst('core:sparkle', { x: at.x, y: at.y + 1.2, z: at.z }, { amount: 0.6 })
    api.events.emit('scenes:taskDone', { scene, task: s.task! })
    hint.value = { ...hint.value!, done: true }
    await sleep(cfg.taskPause)
    hint.value = null
  }

  const walk = async (s: Step, actors: Actors, spots: Record<string, { x: number; z: number }>) => {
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
    if (s.walk === 'player') {
      if (!control().walkTo(Math.floor(to.x), Math.floor(to.z), { gait: s.gait ?? 'walk' })) return
      await waitUntil(() => !api.services.find('player:control') || !control().walking)
      return
    }
    // the close-up holds whom it is of turned to the player: one who walks away is let go of first
    if (who === lastPartner) {
      cutscene()?.end()
      lastPartner = null
    }
    cast.walk(who, to, s.gait === 'run' ? cfg.walkSpeed * 1.8 : s.gait === 'sneak' ? cfg.walkSpeed * 0.5 : cfg.walkSpeed)
    await waitUntil(() => !cast.walks(who))
  }

  /** Nobody is a voice out of nowhere: who has lines and isn't here comes first. */
  const gather = async (p: Performance, actors: Actors) => {
    const comers = api.registry('scenes:actors').all()
    for (const key of new Set(p.acts.flatMap((a) => Object.keys(a.script.cast)))) {
      const comer = comers.find((c) => c.role === key)
      if (actors[key] || !comer || !p.steps.some((s) => s.say === key)) continue
      let came = false
      let who: Target | null = null
      void comer
        .come()
        .catch(() => null)
        .then((it) => {
          who = it
          came = true
        })
      await waitUntil(() => came)
      if (who) actors[key] = who
    }
  }

  const perform = async (p: Performance): Promise<SceneEnd> => {
    const pl = api.entities.player()
    if (gone) return new Promise(() => {}) // (it waited its turn on an island that is left: see the end)
    const { id } = p
    if (!pl) {
      api.log.warn(`no player for scene "${id}"`)
      return { skipped: true, how: 'failed' }
    }
    current.value = id
    skippable.value = p.acts.every((a) => a.opts.skippable !== false)
    skipped = false
    let failed = false
    api.events.emit('scenes:started', p.acts.length > 1 ? { id, scripts: p.acts.map((a) => a.script.id) } : { id })
    const actors: Actors = Object.assign({}, ...p.acts.map((a) => a.opts.actors), { player: pl })
    lastPartner = null
    shown = null
    const names = namesOf(api)
    const vars = p.acts.map((a) => ({ ...names, ...a.opts.vars }))
    // the scene has the player from its first step to its last; the stage (no controls, no HUD) lets go for a task
    const playing = api.control.hold('scenes:play')
    const stage = () => api.control.hold('scenes:stage', { controls: true, hideHud: true })
    let unlock = stage()
    const runner = new SceneRunner(p.steps)
    // what the camera will be sent to may never have been seen yet: it is made ready while they come
    if (p.acts.some((a) => a.place)) void api.render.warmUp()
    try {
      await gather(p, actors)
      while (!runner.done && !wasSkipped()) {
        const s = runner.step!
        const act = p.acts[s.part]!
        if (!forDevice(s, api.input.device.value)) {
          runner.next()
          continue
        }
        switch (kindOf(s)) {
          case 'say': {
            // a line filled from an empty variable ("nothing more to say today") is passed over
            const text = lineOf(s, vars[s.part]!)
            const lead = s.lead && fill(t(s.lead), vars[s.part]!, keyLabel)
            runner.next(text.trim() ? await say(act, s, lead ? led(lead, text) : text, actors, vars[s.part]!) : undefined)
            break
          }
          case 'task': {
            cutscene()?.end()
            unlock()
            // done: whatever they were still walking up to do would cut into the scene
            const def = act.opts.tasks?.[s.task!] ?? api.registry('scenes:tasks').get(s.task!)
            await task(id, s, actors, def, pl, vars[s.part]!, () => {
              control().stop()
              unlock = stage()
            })
            if (wasSkipped()) break
            runner.next()
            break
          }
          case 'walk': {
            await walk(s, actors, act.opts.spots ?? {})
            runner.next()
            break
          }
          case 'face': {
            const at = actors[s.at!] ? posOf(actors[s.at!]!) : act.opts.spots?.[s.at!]
            if (actors[s.face!] && at) cast.face(actors[s.face!]!, at)
            runner.next()
            break
          }
          case 'emote': {
            const who = actors[s.emote!]
            if (who && 'transform' in who) api.services.find('emotes:show')?.show(who as Entity, s.id!)
            runner.next()
            break
          }
          case 'act': {
            if (actors[s.act!]) cast.act(actors[s.act!]!, s.anim!)
            runner.next()
            break
          }
          case 'wait': {
            await sleep(s.wait!)
            runner.next()
            break
          }
          case 'run': {
            const action = act.opts.actions?.[s.run!]
            if (!action) api.log.warn(`scene ${act.script.id}: nothing to run for "${s.run}"`)
            else await Promise.race([new Promise<void>((done) => (letGo = done)), action()])
            runner.next()
            break
          }
          default:
            runner.next()
        }
      }
      // the camera comes back from what was looked at before the player is let go
      if (shown) {
        cutscene()?.show((shown = null))
        await waitUntil(() => !cutscene()?.away)
      }
    } catch (e) {
      failed = true
      api.log.error(`scene ${id} failed:`, e)
    } finally {
      unlock()
      line.value = null
      hint.value = null
      for (const who of Object.values(actors)) cast.stop(who)
      // the player plugin may be gone already (a reload ends the scene)
      const c = api.services.find('player:control')
      if (c?.walking) c.stop()
      cutscene()?.end()
      playing()
      current.value = null
      api.events.emit('scenes:ended', { id, skipped })
    }
    // the island it was played on is gone, and its plugins with it: whoever waits here must not go on on the next one
    if (gone) return new Promise(() => {})
    return { skipped, how: skipped ? by : failed ? 'failed' : 'played' }
  }

  const skip = (how: typeof by = 'skipped') => {
    if (!current.value || skipped) return
    skipped = true
    by = how
    line.value = null
    hint.value = null
    for (const w of waits) w.done()
    waits.clear()
    letGo()
  }
  api.onDispose(() => {
    gone = true
    skip()
  })

  /** The end of the last scene asked for: the next one begins after it. */
  let last: Promise<unknown> = Promise.resolve()
  return {
    current,
    line,
    hint,
    skippable,
    skip,
    /** One scene at a time: this one begins once the one playing has given everything back. */
    play(p: Performance): Promise<SceneEnd> {
      // (asked for by an action of the scene's own, it would wait for the action, and the action for the new scene)
      letGo()
      const playing = last.then(() => perform(p))
      last = playing.catch(() => undefined)
      return playing
    },
    lineOf,
  }
}
