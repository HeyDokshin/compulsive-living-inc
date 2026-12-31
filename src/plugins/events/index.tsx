/**
 * Calendar events: fairs and festivals on dates or weekdays (content/events/events.calendar.json5).
 * While one is on, a guest (content/events/events.guests.json5) stands on the plaza with a small
 * shop of their own, and decor goes up around them. When it's over, they pack up.
 *
 * A seasonal event (`season`) follows the season: in the south its dates are half a year later. An
 * event with `prep` has its guest come that many days early — no decor, no shop yet. Other plugins
 * ask what is going on through `events:now` and add their own buttons to the guest's dialogue with
 * the `events:choices` hook (plugin `festivals` tells a festival's story this way).
 */
import { definePlugin, type Entity, type RegistryEntry, ringSearch, signal, z, registerStrings, t } from '@sdk'
import { MOST_TEMPO, type Habits } from '@shared/idle'
import { turnBy } from '@shared/stroll'
import { nextRun, phaseOf, yearOf, type Run, type When } from './calendar'
import { aboutOf, setupDays } from './days'
import english from './events.en.json'
import { GuestTalk } from './guestTalk'
import { guestTurn } from './standing'

// English under the Russian text: the guests of the fairs and the days of the calendar
registerStrings('en', english)

export interface EventDef extends RegistryEntry, When {
  name: string
  note: string
  guest?: string
  hours: [number, number]
  decor: Array<{ piece: string; variant: string; dx: number; dz: number }>
  shop: Array<{ item: string; price: number }>
  /** Its sign and its colour in the calendar. */
  icon: string
  color: string
}

export interface GuestDef extends RegistryEntry {
  name: string
  animal: string
  /** A skinned body (id in `models`); the head and the parts are then what is shown without it, the colours are not used. */
  skin?: string
  head: string
  /** Other parts of the body that are their own (a tail, flippers): slot of the rig → model. */
  parts?: Record<string, string>
  voice: number
  speed: number
  colors: Record<string, string>
  lines: Record<string, string[]>
  /** What they do more or less than others with nothing to do. */
  habits?: Habits
}

export type EventPhase = 'prep' | 'on'
/** A button another plugin adds to the guest's dialogue; what `run` returns the guest says. */
export interface GuestChoice {
  id: string
  label: string
  run(): string | void
}
/** What is going on at the plaza today. */
export interface EventsNow {
  /** The event that is on or being prepared. */
  event(): EventDef | undefined
  /** How far today's event is; with an id — that event by the calendar, whoever has the plaza today. */
  phase(id?: string): EventPhase | null
  /** The year of the current or the latest festival `id` (a window over the new year is one year's). */
  year(id: string): number
  /** The days of festival `id`: those going on, or the next ones (null: there is no such festival). */
  days(id: string): Run | null
  /** What is said of it (its `note`) beside its name: without the name it begins with. */
  about(id: string): string
  /** The guest, while they stand on the plaza. */
  guest(): Entity | undefined
}

declare module '@sdk' {
  interface Components {
    guest?: { id: string; event: string }
    eventDecor?: { event: string }
  }
  interface Registries {
    'events:calendar': EventDef
    'events:guests': GuestDef
  }
  interface Services {
    'events:now': EventsNow
  }
  interface GameEvents {
    /** The guest has come to the plaza (to prepare the event, or for the event itself). */
    'events:started': { id: string }
    /** The player began to talk to the guest. */
    'events:talked': { guest: string; event: string }
  }
  interface GameHooks {
    /** More to do at the guest: buttons shown in the dialogue before the shop. */
    'events:choices': { value: GuestChoice[]; ctx: { guest: GuestDef; event: EventDef; phase: EventPhase } }
    /** What the guest says first (null: one of their own `greet` lines). */
    'events:greet': { value: string | null; ctx: { guest: GuestDef; event: EventDef; phase: EventPhase } }
  }
}

const Config = z.object({
  /** Force an event (id) for testing; '' = follow the calendar. */
  force: z.string().default(''),
  /** Where the guest stands: this far south of the island middle (cells). */
  plazaOffset: z.number().int().min(0).max(30).default(8).meta({ label: 'plaza offset', step: 1 }),
  /** …or as near to it as there is room, at most this far. */
  plazaRange: z.number().int().min(1).max(60).default(24).meta({ label: 'plaza range', step: 1 }),
  /** The guest looks at a player who is this near (blocks). */
  notices: z.number().min(0).max(20).default(5).meta({ label: 'guest notices within', step: 0.5 }),
  /** …and turns to them so fast (radians a second). */
  turns: z.number().min(0.2).max(20).default(5).meta({ label: 'guest turns (rad/s)', step: 0.1 }),
})

export default definePlugin({
  id: 'events',
  version: '0.1.0',
  description: 'Праздники по календарю: гости на площади, особые лавки, украшения',
  dependsOn: ['items', 'decor', 'characters'],
  optionalDependsOn: ['economy', 'quests', 'villagers', 'daily', 'cutscene', 'calendar'],

  setup(api) {
    const cfg = api.config.define(Config)
    const calendar = api.createRegistry<EventDef>(
      'events:calendar',
      z.looseObject({
        id: z.string(),
        name: z.string(),
        note: z.string().default(''),
        from: z.tuple([z.number(), z.number()]).optional(),
        to: z.tuple([z.number(), z.number()]).optional(),
        weekdays: z.array(z.number()).optional(),
        season: z.enum(['spring', 'summer', 'autumn', 'winter']).optional(),
        prep: z.number().int().min(0).max(60).optional(),
        guest: z.string().optional(),
        hours: z.tuple([z.number(), z.number()]).default([8, 20]),
        decor: z.array(z.object({ piece: z.string(), variant: z.string(), dx: z.number(), dz: z.number() })).default([]),
        shop: z.array(z.object({ item: z.string(), price: z.number().int().min(0) })).default([]),
        icon: z.string().default('flag'),
        color: z.string().default('#7a50dd'),
      }),
    )
    const guests = api.createRegistry<GuestDef>(
      'events:guests',
      z.looseObject({
        id: z.string(),
        name: z.string(),
        animal: z.string(),
        skin: z.string().optional(),
        head: z.string(),
        parts: z.record(z.string(), z.string()).optional(),
        voice: z.number().default(320),
        speed: z.number().default(0.028),
        colors: z.record(z.string(), z.string()).default({}),
        lines: z.record(z.string(), z.array(z.string())).default({}),
        habits: z.object({ tempo: z.number().min(0).max(MOST_TEMPO).optional(), moves: z.record(z.string(), z.number().min(0)).optional() }).optional(),
      }),
    )
    api.components.define('guest', z.object({ id: z.string(), event: z.string() }))
    api.components.define('eventDecor', z.object({ event: z.string() }))

    const dayNow = () => {
      const d = api.time.now()
      return { month: d.month + 1, day: d.day, weekday: d.weekday, year: d.year }
    }
    /** Today's event and how far it is, if any: the first that is on, else the first being prepared. */
    let now: { ev: EventDef; phase: EventPhase } | null = null
    let nowDay = NaN
    let nowForce: string | null = null
    const current = () => {
      const d = api.time.now()
      if (d.dayIndex === nowDay && cfg.force === nowForce) return now
      nowDay = d.dayIndex
      nowForce = cfg.force
      now = null
      if (cfg.force) {
        const ev = calendar.get(cfg.force)
        return (now = ev ? { ev, phase: 'on' } : null)
      }
      const day = dayNow()
      const hemisphere = api.engineConfig.time.hemisphere
      for (const want of ['on', 'prep'] as const) {
        const ev = calendar.all().find((e) => phaseOf(e, day, e.prep ?? 0, hemisphere) === want)
        if (ev) return (now = { ev, phase: want })
      }
      return null
    }
    calendar.onChange(() => (nowDay = NaN))
    const today = (): EventDef | undefined => {
      const c = current()
      return c?.phase === 'on' ? c.ev : undefined
    }
    const present = () => [...api.entities.query('guest', 'transform')]
    const decorUp = () => [...api.entities.query('eventDecor', 'transform')]
    const packUp = () => {
      if (present().length && api.ui.openId.value === 'events:guest') api.ui.close()
      for (const e of [...present(), ...decorUp()]) api.entities.despawn(e)
    }
    // Event decor belongs to the event: it can't be taken home.
    api.hooks.tap('decor:canTake', (ok, { entity }) => ok && !entity.eventDecor)
    // (a festival's decorations are the island's, not the player's furnishing: not turned, pushed or rated)
    api.hooks.tap('decor:fixed', (is, { entity }) => is || !!entity.eventDecor)
    api.hooks.tap('decor:canPush', (ok, { entity }) => ok && !entity.eventDecor)

    /** What the plaza is set up for (a guest who came to prepare has no decor around yet). */
    let stage: EventPhase | null = null
    const setUp = (ev: EventDef, phase: EventPhase) => {
      const pieces = phase === 'on' ? ev.decor : []
      const g = ev.guest ? guests.get(ev.guest) : undefined
      if (!g || !api.services.find('decor:pieces')) return
      const decor = api.services.get('decor:pieces')
      const cx = Math.floor(api.placement.sizeX / 2)
      const cz = Math.floor(api.placement.sizeZ / 2) + cfg.plazaOffset
      const ground = ['#core:ground']
      // room for the guest, the decor around and a free cell in front to talk from
      const at = api.placement.relax((fits) =>
        ringSearch(cx, cz, 0, cfg.plazaRange, (x, z) => {
          // where one can walk to, all of it on one level
          const level = fits(x, z, { front: 1, ground, anywhere: true })
          return level !== null && pieces.every((d) => fits(x + d.dx, z + d.dz, { ground, level }) !== null)
        }),
      )
      if (!at) return
      const { x, z } = at
      const model: NonNullable<Entity['model']> = {
        shape: 'rig',
        ref: 'core:chibi',
        parts: { ...g.parts, head: g.head },
        // (the colours are the voxel figure's: they would dye a skinned body, which has its own)
        ...(g.skin ? { skin: g.skin } : { palette: g.colors }),
        size: [1, 1, 1],
        color: '#fff',
        anchor: 'bottom',
      }
      const e = api.entities.spawn({
        name: g.name,
        transform: { x: x + 0.5, y: api.world.surfaceY(x, z), z: z + 0.5, rotY: 0 },
        model,
        biped: { speed: 0 },
        blobShadow: { radius: api.render.models.breadth(model)?.side ?? 0.34, opacity: 0.3 },
        blocker: { w: 1, d: 1, h: 2 },
        guest: { id: g.id, event: ev.id },
      })
      api.services.get('characters:pose').habits(e, g.habits ?? null)
      for (const d of pieces) {
        const e = decor.place(d.piece, d.variant, x + d.dx, z + d.dz, 0)
        if (e) api.entities.set(e, 'eventDecor', { event: ev.id })
      }
      stage = phase
      api.events.emit('events:started', { id: ev.id })
    }
    // Keep the plaza in step with the calendar and the clock (checked every few seconds).
    let checkIn = 0
    const sync = () => {
      const c = current()
      const ev = c?.ev
      const h = api.time.hour
      const open = !!ev && (ev.hours[0] <= ev.hours[1] ? h >= ev.hours[0] && h < ev.hours[1] : h >= ev.hours[0] || h < ev.hours[1])
      const here = present()[0]
      if (!open || !c) {
        if (here || decorUp().length) packUp()
        return
      }
      if (here && here.guest!.event === c.ev.id && stage === c.phase) return
      packUp()
      setUp(c.ev, c.phase)
    }
    api.services.provide('events:now', {
      event: () => current()?.ev,
      phase: (id) => {
        const c = current()
        if (!id || c?.ev.id === id) return c?.phase ?? null
        // another event has the plaza today (a market on a day of preparation): the calendar still says
        const ev = cfg.force ? undefined : calendar.get(id)
        return ev ? phaseOf(ev, dayNow(), ev.prep ?? 0, api.engineConfig.time.hemisphere) : null
      },
      year: (id) => {
        const ev = calendar.get(id)
        const day = dayNow()
        return ev ? yearOf(ev, day, api.engineConfig.time.hemisphere) : day.year
      },
      days: (id) => {
        const ev = calendar.get(id)
        return ev ? nextRun(ev, api.time.dayIndex, api.engineConfig.time.hemisphere) : null
      },
      about: (id) => {
        const ev = calendar.get(id)
        return ev ? aboutOf(ev) : ''
      },
      guest: () => {
        for (const e of guestQuery) return e
        return undefined
      },
    })
    api.events.on('session:started', () => {
      packUp() // set up fresh from the calendar
      checkIn = 0
    })
    api.config.onChange(() => {
      checkIn = 0
      nowDay = NaN // the hemisphere or the forced event may have changed
    })
    api.systems.add({
      id: 'calendar',
      outdoors: true,
      phase: 'update',
      run: ({ dt }) => {
        if ((checkIn -= dt) > 0) return
        checkIn = 3
        sync()
      },
    })
    // the guest looks at whoever comes close (in a talk with them shown close it is the talk that turns them)
    const guestQuery = api.entities.query('guest', 'transform')
    api.systems.add({
      id: 'guest',
      outdoors: true, // the island waits while you're in a room
      phase: 'frame',
      run: ({ dt }) => {
        const at = api.entities.player()?.transform
        if (!at) return
        const pose = api.services.get('characters:pose')
        const talk = api.services.find('cutscene:talk')
        for (const g of guestQuery) {
          const near = Math.hypot(at.x - g.transform.x, at.z - g.transform.z) < cfg.notices
          pose.gaze(g, near ? at : null)
          if (near) g.transform.rotY = turnBy(g.transform.rotY, guestTurn(g.transform, at, talk?.with(g) ? talk : undefined), cfg.turns * dt)
        }
      },
    })

    const talking = signal<Entity | null>(null)
    api.registry('interactions').register({
      id: 'events:talk',
      entity: 'guest',
      priority: 70,
      anim: 'none',
      label: (ctx) => `${t('Поговорить')}: ${t(guests.get(ctx.target!.guest!.id)?.name ?? '')}`,
      run: (ctx) => {
        talking.value = ctx.target!
        api.events.emit('events:talked', { guest: ctx.target!.guest!.id, event: ctx.target!.guest!.event })
        api.ui.open('events:guest')
      },
    })
    api.services.find('cutscene:talk')?.conversation('events:guest', () => talking.value)
    api.ui.window({
      id: 'events:guest',
      title: 'Гость острова',
      align: 'bottom',
      component: () => <GuestTalk api={api} who={talking} guests={guests} calendar={calendar} phase={() => stage ?? 'on'} />,
    })

    api.findRegistry('daily:sections')?.register({
      id: 'events:today',
      order: 5,
      line: () => {
        const ev = today()
        return ev ? { icon: '🎉', text: `${t(ev.name)}! ${aboutOf(ev)}`, today: true } : null
      },
    })

    setupDays(api, calendar, guests)

    api.commands.register({
      name: 'event',
      description: 'Праздники: event (что сегодня) · event <id> (включить) · event auto',
      usage: '[id | auto]',
      run: ([id]) => {
        if (id === 'auto') cfg.force = ''
        else if (id) {
          const full = id.includes(':') ? id : `events:${id}`
          if (!calendar.has(full)) throw new Error(`нет праздника "${id}": ${calendar.ids().join(', ')}`)
          cfg.force = full
        }
        checkIn = 0
        const ev = today()
        return ev ? `сегодня: ${ev.name}${cfg.force ? ' (включено вручную)' : ''}` : 'сегодня праздников нет'
      },
    })
  },
})
