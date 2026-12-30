/**
 * Festivals with a story (stage 34). A festival of the calendar (`events`) may have an arc: three
 * parts — preparation (the guest comes early), the evening (the days of the event) and the
 * aftermath — of steps played one after another, with optional activities beside the evening's.
 * Steps count what the player does (hands materials to the guest, crafts, talks to neighbours,
 * lights lanterns…); a part's end plays its scene, pays its reward once (`time.claim`) and sends
 * its letter the next morning.
 *
 * A festival that passed unplayed is not lost for a year: the museum's keeper lets one play it
 * from memory on any day (`festivals:arcs`.remember) — the same steps and rewards, and a step that
 * needs the plaza, the guest or the evening has a variant of its own in the data (`memory`).
 *
 * Content is data (content/festivals): arcs, steps and scenes; every text is a key (strings.ts, ru
 * and en). Nothing is rolled back when the date is moved: a year's festival begins once, a
 * finished one stays finished, and a reward that found the pockets full waits until there is room.
 */
import { definePlugin, signal, t, z, type Entity, type Services, type Signal } from '@sdk'
import { capital } from '@shared/lettering'
import { savedNews } from '@shared/savedNews'
import { playTune } from '@shared/tune'
import { activities } from './activities'
import {
  PARTS,
  activeStep,
  begin,
  bump,
  complete,
  freshArc,
  loadArc,
  missed,
  openActivities,
  partDone,
  stepOrder,
  tracked,
  type ArcState,
  type Part,
  counts,
} from './arc'
import { ArcSchema, StepSchema, titleKey, type ArcDef, type ArcStatus, type FestStepDef, type FestivalArcs, type Reward, type Saved } from './defs'
import { Journal, type Fair } from './journal'
import './strings'

type News = Parameters<Services['scenes:play']['tell']>[0]

export type { ArcDef, ArcStatus, FestStepDef, FestivalArcs, Reward, Saved } from './defs'

declare module '@sdk' {
  interface Registries {
    'festivals:arcs': ArcDef
    'festivals:steps': FestStepDef
  }
  interface Services {
    'festivals:arcs': FestivalArcs
  }
  interface GameEvents {
    /** A step / a whole part of a festival's story is done. */
    'festivals:step': { arc: string; step: string }
    'festivals:part': { arc: string; part: Part }
  }
}

/** Two numbers from… to: hours of the day, heights. */
const Hours = z.tuple([z.number().min(0).max(24), z.number().min(0).max(24)])
const Config = z.object({
  /** Hours of the festival evening: its activities are out from… to (may wrap over midnight). */
  evening: Hours.default([17, 24]),
  /** «Огни по острову»: lanterns to light, how far apart they stand (cells), their size (blocks per voxel of a model drawn 16 to a block), seconds between a lit one's twinkles. */
  lights: z
    .object({
      count: z.number().int().min(1).max(20).default(5).meta({ label: 'lanterns', step: 1 }),
      apart: z.number().min(2).max(60).default(12).meta({ label: 'lanterns apart', step: 1 }),
      scale: z.number().min(0.03).max(0.3).default(0.11).meta({ label: 'lantern size', step: 0.01 }),
      sparkle: z.number().min(0.2).max(20).default(2.5).meta({ label: 'lantern twinkle (s)', step: 0.1 }),
    })
    .prefault({}),
  /**
   * «Снежные светлячки»: how many drift around the player, within what radius and at what height
   * (blocks), seconds until a caught one's place is taken, how near the net must come, how fast one
   * drifts (blocks a second) and bobs (turns a second), its size (blocks per voxel).
   */
  snow: z
    .object({
      count: z.number().int().min(1).max(24).default(6).meta({ label: 'snow lights', step: 1 }),
      radius: z.number().min(4).max(40).default(14).meta({ label: 'snow lights within', step: 1 }),
      height: Hours.default([1.2, 2.2]),
      respawn: z.number().min(0).max(300).default(20).meta({ label: 'snow light returns (s)', step: 1 }),
      reach: z.number().min(0.3).max(4).default(1.1).meta({ label: 'catch reach', step: 0.1 }),
      drift: z.number().min(0).max(3).default(0.5).meta({ label: 'drift speed', step: 0.05 }),
      bob: z.number().min(0).max(3).default(0.35).meta({ label: 'bob speed', step: 0.05 }),
      scale: z.number().min(0.01).max(0.2).default(0.045).meta({ label: 'snow light size', step: 0.005 }),
    })
    .prefault({}),
})
export type Cfg = z.infer<typeof Config>

const JOURNAL = 'festivals:journal'

export default definePlugin({
  id: 'festivals',
  version: '0.1.0',
  description: 'Праздники с историей: подготовка, вечер и послевкусие; пропущенный можно пройти по памяти',
  dependsOn: ['items', 'events'],
  optionalDependsOn: ['scenes', 'economy', 'crafting', 'kitchen', 'villagers', 'mail', 'daily', 'phone', 'decor', 'collection', 'calendar'],

  setup(api) {
    const cfg: Cfg = api.config.define(Config)
    const arcs = api.createRegistry<ArcDef>('festivals:arcs', ArcSchema)
    const steps = api.createRegistry<FestStepDef>('festivals:steps', StepSchema)

    // --- state ------------------------------------------------------------------------------------------
    const state: Signal<Saved> = signal({ arcs: {} })
    const touch = () => (state.value = { ...state.value })
    const arcState = (id: string): ArcState => (state.value.arcs[id] ??= freshArc())
    api.save.register<Saved>({
      version: 1,
      save: () => state.value,
      load: (d) => {
        const loaded: Saved = { arcs: {} }
        for (const [id, a] of Object.entries(d?.arcs ?? {})) loaded.arcs[id] = loadArc(a)
        state.value = loaded
      },
    })
    /** The arcs and each one's steps in order, kept until the content changes (read every frame). */
    let defs: ArcDef[] = []
    const orders = new Map<string, FestStepDef[]>()
    arcs.onChange(() => (defs = arcs.all()))
    steps.onChange(() => orders.clear())
    const orderOf = (arc: string): FestStepDef[] => {
      let o = orders.get(arc)
      if (!o) orders.set(arc, (o = stepOrder(steps.all(), arc)))
      return o
    }

    // --- helpers ----------------------------------------------------------------------------------------
    const calendar = () => api.services.get('events:now')
    const phase = (def: ArcDef) => calendar().phase(def.event)
    const yearOf = (def: ArcDef) => calendar().year(def.event)
    const player = (): Entity | undefined => api.entities.player()
    const items = api.registry('items')
    const itemName = (id: string) => t(items.get(id)?.name ?? id)
    /** A recipe is the workbench's or the kitchen's: whichever has it teaches it. */
    const bookOf = (recipe: string) => {
      if (api.findRegistry('crafting:recipes')?.has(recipe)) return api.services.find('crafting:book') ?? null
      if (api.findRegistry('kitchen:dishes')?.has(recipe)) return api.services.find('kitchen:book') ?? null
      return null
    }
    /** What a recipe makes: a decor piece, an item, or a dish (which is an item of the same id). */
    const recipeName = (id: string) => {
      const r = api.findRegistry('crafting:recipes')?.get(id)
      return r?.piece ? t(api.registry('decor:pieces').get(r.piece)?.name ?? r.piece) : itemName(r?.item ?? id)
    }
    const pockets = () => api.services.get('items:inventory')
    const stepTitle = (s: FestStepDef, st: ArcState) => t(titleKey(s, st), { count: tracked(s, st).count })

    /** How the current or latest holding of the festival stands. */
    const statusOf = (def: ArcDef): ArcStatus => {
      const s = arcState(def.id)
      const year = yearOf(def)
      const order = orderOf(def.id)
      if (!missed(order, s, year)) return 'finished'
      if (s.year === year && s.mode === 'memory') return 'memory'
      if (phase(def)) return 'live'
      // its days are over, its story was told: only the aftermath is left
      if (s.year === year && s.mode && activeStep(order, s)?.part === 'after') return 'live'
      return s.mode || s.finished.length ? 'missed' : 'never'
    }
    const playing = (def: ArcDef) => {
      const st = statusOf(def)
      return st === 'live' || st === 'memory'
    }
    /** May the step be done now? Live: preparation while the guest is here, the evening on the event's days; from memory: any day. */
    const openNow = (def: ArcDef, s: ArcState) => {
      const ph = s.mode === 'memory' ? 'on' : phase(def)
      return (step: { part: Part }) => step.part === 'after' || (step.part === 'evening' ? ph === 'on' : ph !== null)
    }

    /** Is it the hour of the festival's activities (its own hours, or the config's evening)? */
    const evening = (def: ArcDef) => {
      const h = api.time.hour
      const [from, to] = def.hours ?? cfg.evening
      return from <= to ? h >= from && h < to : h >= from || h < to
    }
    /** The activities to do right now: live — in the evening's hours of the event's days; from memory — at any hour. */
    const activitiesNow = (def: ArcDef, s: ArcState): FestStepDef[] =>
      s.mode === 'memory' || evening(def) ? openActivities(orderOf(def.id), s).filter(openNow(def, s)) : []

    // --- rewards ----------------------------------------------------------------------------------------
    const claimKey = (def: ArcDef, year: number, what: string) => `festivals:${def.id}:${year}:${what}`
    const rewardOf = (def: ArcDef, what: string): Reward | undefined =>
      (PARTS as readonly string[]).includes(what) ? def.parts[what as Part].reward : steps.get(what)?.reward
    const rewardText = (r: Reward): string =>
      [
        ...(r.items ?? []).map((it) => `${itemName(it.item)}${it.count > 1 ? ` ×${it.count}` : ''}`),
        ...(r.recipes ?? []).map((id) => t('fest.reward.recipe', { name: recipeName(id) })),
        ...(r.bells ? [t('fest.reward.bells', { n: r.bells.toLocaleString(t('fest.numLocale')) })] : []),
      ].join(', ')
    /** Pay a part's or an activity's reward, once. False: the pockets have no room for it, nothing was given or claimed. */
    const pay = (def: ArcDef, year: number, what: string): boolean => {
      const r = rewardOf(def, what)
      const key = claimKey(def, year, what)
      if (!r || api.time.claimed(key)) return true
      const gifts = (r.items ?? []).filter((it) => items.has(it.item))
      if (gifts.length) {
        const p = player()
        if (!p) return false
        const inv = pockets()
        for (let i = 0; i < gifts.length; i++) {
          const left = inv.add(p, gifts[i]!.item, gifts[i]!.count, { quiet: true })
          if (left <= 0) continue
          // no room for all of it: what went in is taken back, the reward waits
          inv.remove(p, gifts[i]!.item, gifts[i]!.count - left)
          for (let k = 0; k < i; k++) inv.remove(p, gifts[k]!.item, gifts[k]!.count)
          return false
        }
      }
      api.time.claim(key)
      if (r.bells) api.services.find('economy:wallet')?.add(r.bells)
      for (const id of r.recipes ?? []) bookOf(id)?.learn(id)
      api.ui.notify(t('fest.reward', { what: rewardText(r) }), { icon: '🎁' })
      return true
    }
    const settle = (def: ArcDef, s: ArcState, what: string) => {
      if (pay(def, s.year, what)) return
      const due = `${s.year}:${what}`
      if (!s.owed.includes(due)) s.owed.push(due)
      api.ui.notify(t('fest.reward.owed'), { icon: '🎒' })
    }
    /** What is owed is tried again (a new day, the journal opened). */
    const retry = () => {
      for (const def of defs) {
        const s = state.value.arcs[def.id]
        if (!s?.owed.length) continue
        s.owed = s.owed.filter((due) => {
          const cut = due.indexOf(':')
          return !pay(def, Number(due.slice(0, cut)), due.slice(cut + 1))
        })
      }
    }
    const letters = () => {
      if (!api.services.find('mail:box')) return
      for (const def of defs) {
        const s = state.value.arcs[def.id]
        if (!s?.mode) continue
        for (const part of PARTS) {
          const l = def.parts[part].letter
          if (!l || !partDone(orderOf(def.id), part, s.done) || !api.time.claim(claimKey(def, s.year, `${part}:letter`))) continue
          const gift = l.gift && items.has(l.gift.item) ? l.gift : undefined
          api.services
            .find('mail:box')
            ?.send({ from: t(l.from), text: capital(t(l.text, { player: api.session.player || t('друг') })), ...(gift ? { gift } : {}) })
        }
      }
    }

    // --- the story moving on ----------------------------------------------------------------------------
    const queue = (s: ArcState, scene: string | undefined) => {
      if (scene && !s.scenes.includes(scene)) s.scenes.push(scene)
    }
    const chime = (notes: number[]) => playTune(api.audio, notes, { wave: 'triangle', duration: 0.18, gain: 0.09, step: 0.09 })
    /** A step is done: its scene, an activity's reward, and — when it closed the part — the part's scene and reward. */
    const finish = (def: ArcDef, step: FestStepDef) => {
      const s = arcState(def.id)
      const title = stepTitle(step, s)
      complete(s, step)
      api.events.emit('festivals:step', { arc: def.id, step: step.id })
      api.ui.notify(t('fest.step.done', { name: t(def.name), title }), { icon: '🏮' })
      chime([72, 76, 79])
      queue(s, step.scene)
      if (step.optional) settle(def, s, step.id)
      else if (partDone(orderOf(def.id), step.part, s.done)) {
        const part = def.parts[step.part]
        queue(s, part.scene)
        settle(def, s, step.part)
        api.events.emit('festivals:part', { arc: def.id, part: step.part })
        api.ui.notify(t('fest.part.done', { name: t(def.name), title: t(part.title) }), { icon: '📜' })
        if (!activeStep(orderOf(def.id), s) && !s.finished.includes(s.year)) s.finished.push(s.year)
      }
    }
    const trackArc = (def: ArcDef, kind: string, by: number, match?: (p: Record<string, unknown>) => boolean) => {
      const s = state.value.arcs[def.id]
      if (!s?.mode || !playing(def) || !counts(orderOf(def.id), s, kind)) return
      // an activity counts in its hours only (a fish of the morning is not the night's bite)
      const may = openNow(def, s)
      const inHours = s.mode === 'memory' || evening(def)
      const step = bump(orderOf(def.id), s, kind, by, match, (x) => may(x) && (!x.optional || inHours))
      if (step) finish(def, step)
      touch()
    }
    const track = (kind: string, by = 1, match?: (p: Record<string, unknown>) => boolean) => {
      for (const def of defs) trackArc(def, kind, by, match)
    }
    /** A festival whose guest has come begins (once a year); what is owed is tried again. */
    const refresh = () => {
      for (const def of defs) if (phase(def)) begin(arcState(def.id), yearOf(def), 'live')
      retry()
      touch()
    }

    // --- handing things over ----------------------------------------------------------------------------
    const fits = (id: string, p: Record<string, unknown>) =>
      typeof p.item === 'string' ? id === p.item : typeof p.tag === 'string' && items.isTagged(id, p.tag)
    /** The story step, if it asks for things and may be done now. */
    const asking = (def: ArcDef) => {
      const s = state.value.arcs[def.id]
      if (!s?.mode || !playing(def)) return null
      const step = activeStep(orderOf(def.id), s)
      if (!step || !openNow(def, s)(step)) return null
      const tr = tracked(step, s)
      return tr.track === 'deliver' ? { params: tr.params, left: tr.count - (s.progress[step.id] ?? 0) } : null
    }
    const wanted = (def: ArcDef) => {
      const ask = asking(def)
      if (!ask) return null
      const p = player()
      let have = 0
      for (const st of (p && pockets().of(p)?.slots) || []) if (st && fits(st.id, ask.params)) have += st.count
      const what = typeof ask.params.name === 'string' ? t(ask.params.name) : itemName(String(ask.params.item ?? ask.params.tag ?? ''))
      return { what, left: ask.left, have }
    }
    const deliver = (def: ArcDef): number => {
      const ask = asking(def)
      const p = player()
      if (!ask || !p) return 0
      let left = ask.left
      const inv = pockets()
      const kinds = new Set<string>()
      for (const st of inv.of(p)?.slots ?? []) if (st && fits(st.id, ask.params)) kinds.add(st.id)
      for (const id of kinds) if (left > 0) left -= inv.remove(p, id, Math.min(left, inv.count(p, id)))
      const given = ask.left - left
      if (given > 0) trackArc(def, 'deliver', given)
      return given
    }

    // --- game events ------------------------------------------------------------------------------------
    api.events.on('time:day', () => {
      track('morning')
      refresh()
      letters()
    })
    api.events.on('session:started', refresh)
    api.events.on('events:started', refresh)
    /** What only the festival itself counts: handing things over, its guest, its evening games, a new morning. */
    const OWN = new Set(['deliver', 'guest', 'light', 'catch', 'morning'])
    // Whatever else a step counts is a deed of the player's, whoever's plugin it was done in (a mod's too). What is
    // caught for the collection is `collect` here: `catch` is the festival's own game of the evening.
    api.deeds.on((deed) => {
      const kind = deed.kind === 'catch' ? 'collect' : deed.kind
      if (OWN.has(kind) || !api.deeds.byPlayer(deed)) return
      if (kind !== 'talk') return track(kind, deed.count, (p) => api.deeds.fits(deed, p))
      // a word with each neighbour counts once a step
      const id = deed.id
      if (!id) return
      for (const def of defs) {
        const s = state.value.arcs[def.id]
        const step = s?.mode ? activeStep(orderOf(def.id), s) : null
        if (!s || !step || tracked(step, s).track !== 'talk' || s.talked.includes(id) || !playing(def) || !openNow(def, s)(step)) continue
        s.talked.push(id)
        trackArc(def, 'talk', 1)
      }
    })
    const liveAt = (event: string) => defs.find((d) => d.event === event && arcState(d.id).mode === 'live' && statusOf(d) === 'live')
    api.events.on('events:talked', ({ event }) => {
      const def = liveAt(event)
      if (!def) return
      const s = arcState(def.id)
      if (def.intro && api.time.claim(claimKey(def, s.year, 'intro'))) queue(s, def.intro)
      trackArc(def, 'guest', 1)
    })
    // the neighbours have a word about a festival whose evening was played (their lines' `when.flag`)
    api.hooks.tap('villagers:flags', (flags) => {
      let out = flags
      for (const def of defs) {
        const s = state.value.arcs[def.id]
        if (s?.mode && partDone(orderOf(def.id), 'evening', s.done)) out = [...out, `${def.id}_evening`]
      }
      return out
    })
    // at the guest: their words for the part being played, and a button to hand over what the step asks
    api.hooks.tap('events:greet', (line, { event }) => {
      const def = liveAt(event.id)
      const step = def && activeStep(orderOf(def.id), arcState(def.id))
      const greet = step && def.parts[step.part].greet
      return greet ? t(greet) : line
    })
    api.hooks.tap('events:choices', (list, { event }) => {
      const def = liveAt(event.id)
      const w = def && wanted(def)
      if (!def || !w) return list
      list.push({
        id: `festivals:deliver:${def.id}`,
        label: t('fest.deliver.label', { what: w.what, count: w.left }),
        run: () => {
          const given = deliver(def)
          return given > 0 ? t('fest.deliver.thanks', { count: given }) : t('fest.deliver.short', { what: w.what, count: w.left })
        },
      })
      return list
    })

    // --- the service ------------------------------------------------------------------------------------
    const byId = (id: string) => defs.find((d) => d.id === id)
    api.services.provide('festivals:arcs', {
      list: () => defs.map((def) => ({ id: def.id, name: t(def.name), year: yearOf(def), state: statusOf(def) })),
      active: () => {
        const def = defs.find(playing)
        if (!def) return null
        const s = arcState(def.id)
        return { arc: def.id, step: activeStep(orderOf(def.id), s), activities: activitiesNow(def, s) }
      },
      remember: (id) => {
        const def = byId(id)
        if (!def || phase(def)) return false
        const st = statusOf(def)
        if (st !== 'missed' && st !== 'never') return false
        begin(arcState(def.id), yearOf(def), 'memory')
        touch()
        return true
      },
      progress: (id) => {
        const step = steps.get(id)
        const s = step && state.value.arcs[step.arc]
        if (!step || !s) return 0
        return s.done.includes(id) ? tracked(step, s).count : (s.progress[id] ?? 0)
      },
      track,
      wanted: (id) => {
        const def = byId(id)
        return def ? wanted(def) : null
      },
      deliver: (id) => {
        const def = byId(id)
        return def ? deliver(def) : 0
      },
    })

    // --- scenes: told by the guest when there is a moment for it (kept over a reload) ----------------------
    const tell = savedNews((news: News) => api.services.find('scenes:play')?.tell(news), touch)
    const talesOf = (def: ArcDef) => {
      const list = () => arcState(def.id).scenes
      const newsOf = (script: string): News => ({
        script,
        topic: 'festivals',
        teller: def.event,
        as: 'guest',
        facts: { what: t('fest.what', { name: t(def.name) }) },
        stage: () => {
          const guest = calendar().guest()
          return guest?.guest?.event === def.event ? { actors: { guest } } : {}
        },
      })
      return () => tell(list, newsOf)
    }
    const tales = new Map<ArcDef, () => void>()
    api.systems.add({
      id: 'story',
      phase: 'frame',
      run: () => {
        for (let i = 0; i < defs.length; i++) {
          const def = defs[i]!
          if (!state.value.arcs[def.id]?.scenes.length) continue
          if (!tales.has(def)) tales.set(def, talesOf(def))
          tales.get(def)!()
        }
      },
    })

    // --- the evening's activities -------------------------------------------------------------------------
    activities(api, cfg, {
      open: (kind) => {
        for (const def of defs) {
          const s = state.value.arcs[def.id]
          if (!s?.mode || !playing(def)) continue
          const act = activitiesNow(def, s).find((a) => tracked(a, s).track === kind)
          if (act) return { id: act.id, params: tracked(act, s).params, count: tracked(act, s).count, done: s.progress[act.id] ?? 0 }
        }
        // things set out that are all done (lanterns alight) stay out for as long as the evening lasts
        if (kind === 'light')
          for (const def of defs) {
            const s = state.value.arcs[def.id]
            if (!s?.mode || !playing(def) || !(s.mode === 'memory' || evening(def))) continue
            const lit = orderOf(def.id).find((a) => a.optional && tracked(a, s).track === kind && s.done.includes(a.id) && openNow(def, s)(a))
            if (lit) return { id: lit.id, params: tracked(lit, s).params, count: tracked(lit, s).count, done: tracked(lit, s).count }
          }
        return null
      },
      track,
    })

    // --- the journal, the phone, the morning card ---------------------------------------------------------
    const opened = signal<string | null>(null)
    /** Every festival of the year, with a story or without, the nearest first. */
    const fairs = (): Fair[] => {
      const now = api.services.get('events:now')
      return api
        .registry('events:calendar')
        .all()
        .flatMap((e) => {
          const run = e.from && now.days(e.id)
          if (!run) return []
          const arc = defs.find((d) => d.event === e.id)
          const { id, icon, color } = e
          return [{ id, icon, color, name: t(arc?.name ?? e.name), note: now.about(e.id), ...run, preparing: now.phase(id) === 'prep', arc }]
        })
        .sort((a, b) => a.from - b.from)
    }
    api.ui.window({
      id: JOURNAL,
      title: 'fest.journal',
      sheet: 'narrow',
      onBack: () => {
        const was = !!opened.value
        opened.value = null
        return was
      },
      component: () => <Journal {...{ api, state, opened, fairs }} order={orderOf} status={statusOf} year={yearOf} activities={activitiesNow} />,
    })
    api.events.on('ui:closed', ({ id }) => {
      if (id === JOURNAL) opened.value = null
    })
    api.events.on('ui:opened', ({ id }) => {
      if (id !== JOURNAL) return
      retry()
      touch()
    })
    api.findRegistry('phone:apps')?.register({ id: 'festivals:journal', name: 'fest.journal', icon: '🏮', color: '#ffe2a8', order: 35, window: JOURNAL })
    api.findRegistry('daily:sections')?.register({
      id: 'festivals:story',
      order: 6,
      line: () => {
        const def = defs.find((d) => statusOf(d) === 'live')
        if (!def) return null
        const s = arcState(def.id)
        const step = activeStep(orderOf(def.id), s)
        return step ? { icon: '🏮', text: t('fest.daily', { name: t(def.name), step: stepTitle(step, s) }), today: true } : null
      },
    })

    api.commands.register({
      name: 'festival',
      description: 'Праздники с историей: festival (что идёт) · journal · next (выполнить шаг) · remember <id>',
      usage: '[journal | next | remember <id>]',
      run: ([what, arg]) => {
        if (what === 'journal') api.ui.open(JOURNAL)
        if (what === 'remember' && arg) api.services.get('festivals:arcs').remember(arg.includes(':') ? arg : `festivals:${arg}`)
        if (what === 'next') {
          const def = defs.find(playing)
          const step = def && activeStep(orderOf(def.id), arcState(def.id))
          if (def && step) finish(def, step)
          touch()
        }
        return defs.map((d) => `${d.id}: ${statusOf(d)} (${yearOf(d)})`).join('\n') || 'no festivals with a story'
      },
    })
  },
})
