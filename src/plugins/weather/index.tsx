/**
 * Weather. By default it is the real one outside: an approximate place from the internet address (no
 * permission asked) and an hourly forecast for it, asked for again every hour; without a network, or
 * if the player prefers, the island makes its own, hour by hour. Types are data
 * (content/weather/weather.types.json5). It changes the light, draws rain, snow, mist and lightning,
 * moves the plants, leaves puddles, fresh snow and rime on the ground, and tells other plugins (`weather:forecast`) what it is like and on which days it
 * rained — the garden counts that as watering.
 */
import { definePlugin, effect, localeTag, signal, t, ui, registerStrings } from '@sdk'
import { dayWeather, rainedOn, weatherAt } from './forecast'
import { groundAfter, type Ground, type HourSky } from './ground'
import { daylightAt, LiveWeather, momentAt, rainyDays, typeFor, type Moment } from './live'
import { Config, TypeSchema } from './config'
import { NightMist } from './nightMist'
import { Precipitation } from './precipitation'
import type { Look, WeatherDef } from './types'
import english from './weather.en.json'

// English under the Russian text: the kinds of weather
registerStrings('en', english)

export type { WeatherDef, WeatherForecast } from './types'

const NO_CTX: Record<string, never> = {}

const OPTION = 'weather:source'
const CACHE = 'cl-weather'
/** Days whose rain is remembered (with the island). */
const REMEMBER = 60

const HOUR = 3_600_000

const CALM: Look = { sun: 1, ambient: 1, tint: 0, rain: 0, snow: 0, mist: 0, wind: 0.2 }

export default definePlugin({
  id: 'weather',
  version: '0.2.0',
  description: 'Погода: настоящая за окном или своя у острова',
  optionalDependsOn: ['daily'],

  setup(api) {
    const cfg = api.config.define(Config)
    const types = api.createRegistry<WeatherDef>('weather:types', TypeSchema)
    const all = () => types.all()

    /** Seconds to the next look at the forecast. */
    let checkIn = 0

    // --- the real weather ---------------------------------------------------------------------------
    const live = new LiveWeather(
      cfg.real,
      {
        read: () => {
          try {
            return JSON.parse(localStorage.getItem(CACHE) ?? 'null')
          } catch {
            return null
          }
        },
        write: (v) => {
          try {
            if (v === null) localStorage.removeItem(CACHE)
            else localStorage.setItem(CACHE, JSON.stringify(v))
          } catch {
            // not remembered: asked again next time
          }
        },
      },
      async (url, signal) => {
        const r = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' })
        if (!r.ok) throw new Error(`${r.status} ${new URL(url).host}`)
        return (await r.json()) as unknown
      },
      (text, e) => api.log.info(text, e instanceof Error ? e.message : String(e)),
    )
    api.onDispose(() => live.stop())
    const wanted = () => api.options.get(OPTION) === 'real'
    const statusVersion = signal(0)
    api.registry('options').register({
      id: OPTION,
      order: 10,
      label: 'Погода',
      choices: [
        ['real', 'Как за окном'],
        ['island', 'Своя у острова'],
      ],
      default: 'real',
      hint: () => {
        statusVersion.value
        if (!wanted()) return t('Остров сам решает, какая погода. Игра не обращается к сети за погодой.')
        const at = live.updatedAt
        const where = live.place ? live.place.name || t('место рядом с вами') : ''
        const when = at ? new Date(at).toLocaleTimeString(localeTag(), { hour: '2-digit', minute: '2-digit' }) : ''
        const now = at && where ? t('Сейчас: {where}, обновлено в {when}. ', { where, when }) : t('Погоды из сети пока нет — остров показывает свою. ')
        return t(
          '{now}Город определяется примерно, по интернет-адресу (сервисы ipwho.is и geojs.io), хранится только в этом браузере и не попадает в сохранения. Прогноз: Open-Meteo.com.',
          { now },
        )
      },
    })
    const rained = new Map<number, boolean>()
    api.save.register<Array<[number, boolean]>>({
      version: 1,
      save: () => [...rained].sort((a, b) => b[0] - a[0]).slice(0, REMEMBER),
      load: (d) => {
        rained.clear()
        for (const [day, yes] of d) rained.set(day, yes)
      },
    })
    const waters = (code: number) => typeFor(all(), code)?.waters ?? false
    /** Days the forecast has already seen. */
    const learn = () => {
      const h = live.hourly
      if (!h || !wanted()) return
      for (const [day, yes] of rainyDays(h, waters, Date.now())) rained.set(day, yes || (rained.get(day) ?? false))
    }
    const refresh = async () => {
      if (!(await live.update(Date.now()))) return
      learn()
      statusVersion.value++
      checkIn = 0
    }
    api.onDispose(
      effect(() => {
        if (wanted()) learn()
        else live.forget()
        checkIn = 0
      }),
    )

    // --- what it is like now ------------------------------------------------------------------------
    let moment: Moment | null = null
    const own = (hour: number, day = api.time.dayIndex) => weatherAt(all(), api.world.seed, day, hour, api.time.seasonOn(day))
    const choose = (): WeatherDef | undefined => {
      moment = null
      if (cfg.force) return types.get(cfg.force) ?? undefined
      const now = api.time.now()
      if (wanted() && live.hourly) {
        // the game clock's hour: a clock turned far away has no real weather
        moment = momentAt(live.hourly, now.ms)
        const t = moment ? typeFor(all(), moment.code) : undefined
        if (t && moment) {
          const windy = t.precipitation === 'none' && !t.mist && moment.wind >= cfg.real.windyFrom ? types.get(cfg.real.windyType) : undefined
          return windy ?? t
        }
        moment = null
      }
      return own(now.hour)
    }
    const shown = signal<{ def: WeatherDef; night: boolean; temp: number | null } | undefined>(undefined)
    let current: WeatherDef | undefined
    const look: Look = { ...CALM }
    const goal: Look = { ...CALM }
    const tint = new api.render.three.Color('#ffffff')
    const tintGoal = new api.render.three.Color('#ffffff')
    let fresh = true
    const amount = (mm: number) => Math.min(cfg.real.most, cfg.real.least + mm * cfg.real.perMm)

    // --- what the last hours left on the ground -----------------------------------------------------
    const ground: Ground = { wet: 0, snow: 0, frost: 0, thawed: 0, wetOpen: 0, wetShade: 0 }
    let hours: HourSky[] = []
    let hoursKey = ''
    /** For looking at how the ground dries (`weather dried <hours>`): this long since a downpour, or null. Not saved. */
    let dried: number | null = null
    /** The weather of an hour, `back` hours ago. */
    const skyBack = (back: number): HourSky => {
      const now = api.time.now()
      const forced = cfg.force ? types.get(cfg.force) : undefined
      const m = !forced && wanted() && live.hourly ? momentAt(live.hourly, now.ms - back * HOUR) : null
      const at = Math.floor(now.hour) - back
      const t = forced ?? (m ? typeFor(all(), m.code) : own(((at % 24) + 24) % 24, now.dayIndex + Math.floor(at / 24)))
      if (!t) return { rain: 0, snow: 0, frost: 0, sun: 0 }
      return {
        rain: t.precipitation !== 'rain' ? 0 : m ? amount(m.rain) : t.intensity,
        snow: t.precipitation !== 'snow' ? 0 : m ? amount(m.snow) : t.intensity,
        frost: t.frost,
        mild: m ? (m.temp - cfg.ground.mildFrom) / Math.max(0.1, cfg.ground.mildFull - cfg.ground.mildFrom) : 0,
        // the sun dries by day only
        sun: Math.max(0, Math.sin(((((at % 24) + 24) % 24) + 0.5 - 6) * (Math.PI / 12))) * t.light.sun,
      }
    }
    const lie = () => {
      const now = api.time.now()
      const key = `${api.world.seed} ${now.dayIndex} ${Math.floor(now.hour)} ${cfg.force} ${wanted() ? live.updatedAt : ''} ${cfg.ground.hours} ${dried}`
      if (key !== hoursKey) {
        hoursKey = key
        hours =
          dried === null
            ? Array.from({ length: cfg.ground.hours }, (_, i) => skyBack(cfg.ground.hours - 1 - i))
            : Array.from({ length: DOWNPOUR + Math.ceil(dried) }, (_, i) =>
                i < DOWNPOUR ? { rain: 1, snow: 0, frost: 0, sun: 0 } : { rain: 0, snow: 0, frost: 0, sun: 1 },
              )
      }
      groundAfter(hours, dried === null ? now.hour % 1 : dried - Math.ceil(dried) + 1, cfg.ground, ground)
    }

    let checkedAt = 0
    const check = () => {
      const ms = api.time.now().ms
      // another date or hour was chosen: its weather doesn't creep in, it is simply there
      if (Math.abs(ms - checkedAt) > cfg.ground.jump * 60_000) fresh = true
      checkedAt = ms
      const def = choose()
      if (!def) return
      lie()
      goal.sun = def.light.sun
      goal.ambient = def.light.ambient
      goal.tint = def.light.tint ? def.light.tintAmount : 0
      if (def.light.tint) tintGoal.set(def.light.tint)
      goal.mist = def.mist
      goal.wind = def.wind
      goal.rain = def.precipitation === 'rain' ? def.intensity : 0
      goal.snow = def.precipitation === 'snow' ? def.intensity : 0
      if (moment) {
        // the forecast's amounts, on their way from hour to hour
        goal.wind = Math.min(1.2, moment.wind / cfg.real.strongWind)
        if (def.precipitation === 'rain') goal.rain = amount(moment.rain)
        else if (def.precipitation === 'snow') goal.snow = amount(moment.snow)
        else if (!def.mist) goal.sun = 1 - cfg.real.cloudShade * (moment.cloud / 100)
      }
      if (fresh) {
        fresh = false
        Object.assign(look, goal)
        tint.copy(tintGoal)
      }
      if (def.waters) rained.set(api.time.dayIndex, true)
      // (by the light: the sun is up from 6 to 18 of its hours, whenever that is on the clock)
      const night = api.time.sunHour < 6 || api.time.sunHour >= 18
      const temp = moment ? Math.round(moment.temp) : null
      const s = shown.value
      if (s?.def !== def || s.night !== night || s.temp !== temp) shown.value = { def, night, temp }
      if (def.id === current?.id) return
      current = def
      api.events.emit('weather:changed', { id: def.id })
    }

    api.services.provide('weather:forecast', {
      current: () => current,
      rainedOn: (day) => (cfg.force ? !!types.get(cfg.force)?.waters : (rained.get(day) ?? rainedOn(all(), api.world.seed, day, api.time.seasonOn(day)))),
      live: () => !!moment,
      temperature: () => (moment ? moment.temp : null),
      wind: () => look.wind,
      ground: () => ground,
    })

    let flash = 0
    api.hooks.tap('light:adjust', (st) => {
      st.sunIntensity *= look.sun
      st.gloom = Math.max(st.gloom, 1 - look.sun)
      st.ambient *= look.ambient + flash * cfg.lightning
      if (look.tint > 0.002) {
        st.sky.lerp(tint, look.tint)
        st.background.lerp(tint, Math.min(1, look.tint * 1.2))
        st.sun.lerp(tint, look.tint * 0.6)
      }
      return st
    })

    const fx = new Precipitation(api, cfg)
    const night = new NightMist(api, cfg)
    api.events.on('world:generated', () => night.stale())
    api.events.on('time:day', () => night.stale())
    const cover = { wet: 0, wetOpen: 0, wetShade: 0, frost: 0, rain: 0, snowfall: 0, overcast: 0, mist: 0, pools: 0 }
    let flashIn = cfg.flashFrom
    /** The daylight last told to the renderer (-1: the island's own). */
    let sunKey = -1
    let thunderIn = -1
    api.systems.add({
      id: 'weather',
      phase: 'render',
      run: ({ dt }) => {
        if ((checkIn -= dt) <= 0) {
          checkIn = 1
          if (wanted() && live.due(Date.now()) && navigator.onLine !== false) void refresh()
          check()
          // the real sky's sunrise and sunset with the real weather; the island's own hours otherwise
          const sun = wanted() && !cfg.force && live.sun ? daylightAt(live.sun, api.time.now().ms) : null
          const key = sun ? sun.sunrise * 100 + sun.sunset : -1
          if (key !== sunKey) {
            sunKey = key
            api.render.weather.daylight(sun)
          }
        }
        const k = 1 - Math.exp((-3 / cfg.blend) * dt)
        for (const key of KEYS) look[key] += ((key === 'mist' ? Math.min(1, api.hooks.run('weather:mist', goal.mist, NO_CTX)) : goal[key]) - look[key]) * k
        tint.lerp(tintGoal, k)
        api.render.weather.wind(0.6 + look.wind * 2)

        // lightning now and then, the thunder a little after it
        const out = api.interiors.outdoors ? 1 : 0
        flash = Math.max(0, flash - dt * 3.2)
        if (current?.lightning && (flashIn -= dt) <= 0) {
          flashIn = cfg.flashFrom + Math.random() * Math.max(0, cfg.flashTo - cfg.flashFrom)
          flash = out * (0.6 + Math.random() * 0.4)
          thunderIn = 0.5 + Math.random() * 2.2
        }
        if (thunderIn > 0 && (thunderIn -= dt) <= 0) api.audio.play('weather:thunder', { volume: out ? 1 : 0.35 })
        cover.wet = ground.wet * out
        cover.wetOpen = ground.wetOpen * out
        cover.wetShade = ground.wetShade * out
        cover.frost = ground.frost * out
        cover.rain = look.rain * out
        cover.snowfall = look.snow * out
        // (half the sun hidden: as grey as it gets)
        cover.overcast = Math.min(1, Math.max(0, 1 - look.sun) * 2) * out
        cover.mist = look.mist * out
        cover.pools = night.amount(look.wind, look.rain, out)
        api.render.weather.set(cover)
        fx.update(dt, look, out, ground.wetShade, ground.snow)
      },
    })
    api.config.onChange(() => {
      checkIn = 0
      fx.showShelter()
      night.stale()
    })
    api.events.on('session:started', () => {
      fresh = true
      current = undefined
      checkIn = 0
      night.stale()
      learn()
    })

    api.ui.slot(
      'hud.topRight',
      () => (
        <ui.Quiet watch={shown.value?.def.id} seconds={6}>
          <WeatherPill shown={shown} />
        </ui.Quiet>
      ),
      { order: 10 },
    )

    // A line for the morning note: the day's forecast, merging repeats ("утром и днём ясно").
    const atHour = (hour: number): WeatherDef | undefined => {
      const now = api.time.now()
      const m = wanted() && live.hourly && !cfg.force ? momentAt(live.hourly, now.ms + (hour - now.hour) * 3_600_000) : null
      return (m && typeFor(all(), m.code)) || own(hour)
    }
    api.findRegistry('daily:sections')?.register({
      id: 'weather:today',
      order: 10,
      line: () => {
        const parts: Array<[string, WeatherDef | undefined]> = [
          [t('утром'), atHour(8)],
          [t('днём'), atHour(13)],
          [t('вечером'), atHour(19)],
        ]
        const groups: Array<[string[], WeatherDef]> = []
        for (const [when, w] of parts) {
          if (!w) continue
          const last = groups[groups.length - 1]
          if (last && last[1].id === w.id) last[0].push(when)
          else groups.push([[when], w])
        }
        if (!groups.length) return null
        const text =
          groups.length === 1
            ? t('Весь день {v}', { v: t(groups[0]![1].name).toLowerCase() })
            : groups.map(([w, d]) => `${w.join(t(' и '))} ${t(d.name).toLowerCase()}`).join(', ')
        return { icon: (current ?? groups[0]![1]).icon, text: text[0]!.toUpperCase() + text.slice(1) + '.', today: true }
      },
    })
    api.commands.register({
      name: 'weather',
      description: t(
        'Погода: weather (сейчас и на сегодня) · weather <id> (зафиксировать) · weather auto · weather dried <часы | off> (земля через столько часов после ливня)',
      ),
      usage: '[id | auto | dried <hours | off>]',
      run: ([id, arg]) => {
        if (id === 'dried') {
          const h = Number(arg)
          if (arg !== 'off' && !(h >= 0 && h <= DRIED_MOST)) throw new Error(t('weather dried <часы | off>'))
          dried = arg === 'off' ? null : h
        } else if (id === 'auto') {
          cfg.force = ''
          dried = null
        } else if (id) {
          dried = null
          const full = id.includes(':') ? id : `weather:${id}`
          if (!types.has(full)) throw new Error(t('нет погоды "{id}": {v}', { id, v: types.ids().join(', ') }))
          cfg.force = full
        }
        checkIn = 0
        check()
        const now = api.time.now()
        const mine = dayWeather(all(), api.world.seed, now.dayIndex, now.season)
        const day = mine.map((t, h) => `${String(h).padStart(2, '0')} ${(atHour(h) ?? t)?.icon ?? '?'}`).join('  ')
        return [
          t('сейчас: {now}{how}', {
            now: t(choose()?.name ?? '?'),
            how: cfg.force ? t(' (зафиксировано)') : moment ? t(' (как за окном)') : t(' (своя у острова)'),
          }),
          t('сегодня: {day}', { day }),
          t('земля: вода {wet} (песок {open}, укрытие {shade}) · свежий снег {snow} · талость {thawed} · иней {frost}', {
            wet: ground.wet.toFixed(2),
            open: ground.wetOpen.toFixed(2),
            shade: ground.wetShade.toFixed(2),
            snow: ground.snow.toFixed(2),
            thawed: ground.thawed.toFixed(2),
            frost: ground.frost.toFixed(2),
          }),
        ].join('\n')
      },
    })
  },
})

/** Hours of plain rain before `weather dried` starts counting, and the most hours it counts. */
const DOWNPOUR = 3
const DRIED_MOST = 96

const KEYS = ['sun', 'ambient', 'tint', 'rain', 'snow', 'mist', 'wind'] as const satisfies ReadonlyArray<keyof Look>

function WeatherPill({ shown }: { shown: ReturnType<typeof signal<{ def: WeatherDef; night: boolean; temp: number | null } | undefined>> }) {
  const s = shown.value
  if (!s) return null
  const face = (s.night && s.def.night) || s.def
  return (
    <ui.Pill>
      <ui.AnyIcon value={face.icon} size={26} />
      <span>{t(face.name)}</span>
      {s.temp !== null && <span style={{ color: 'var(--ui-text-soft)' }}>{s.temp > 0 ? `+${s.temp}` : s.temp < 0 ? `−${-s.temp}` : '0'}°</span>}
    </ui.Pill>
  )
}
