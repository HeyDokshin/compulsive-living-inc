/**
 * Weather. By default it is the real one outside: an approximate place from the internet address (no
 * permission asked) and an hourly forecast for it, asked for again every hour; without a network, or
 * if the player prefers, the island makes its own, hour by hour. Types are data
 * (content/weather/weather.types.json5). It changes the light, draws rain, snow, mist and lightning,
 * moves the plants, leaves puddles, fresh snow and rime on the ground, and tells other plugins (`weather:forecast`) what it is like and on which days it
 * rained — the garden counts that as watering.
 */
import { definePlugin, effect, signal, ui, z, type LoopHandle, type PluginApi, type RegistryEntry } from '@sdk'
import { dripRate, eaveRate } from './drip'
import { EaveDrops } from './eaveDrops'
import { eavePoints } from './eaves'
import { stampCrown, stampWalls } from './shelter'
import { dayWeather, rainedOn, weatherAt, type SeasonName } from './forecast'
import { groundAfter, type Ground, type HourSky } from './ground'
import { LiveWeather, momentAt, rainyDays, typeFor, type Moment } from './live'

export interface WeatherDef extends RegistryEntry {
  name: string
  icon: string
  night?: { name: string; icon: string }
  /** WMO weather codes it stands for. */
  codes: number[]
  weights: Partial<Record<SeasonName, number>>
  hours: Array<[number, number, number]>
  light: { sun: number; ambient: number; tint?: string; tintAmount: number }
  precipitation: 'none' | 'rain' | 'snow'
  intensity: number
  mist: number
  lightning: boolean
  wind: number
  /** Rime grows on the ground (0…1). */
  frost: number
  /** Shadows of passing clouds on the ground (0…1). */
  clouds: number
  waters: boolean
}

export interface WeatherForecast {
  /** Weather right now. */
  current(): WeatherDef | undefined
  /** Did watering weather (rain) happen on that game day? */
  rainedOn(dayIndex: number): boolean
  /** Is it the real weather outside (and not the island's own)? */
  live(): boolean
  /** Real temperature (°C), when known. */
  temperature(): number | null
  /** 0 = still … 1 = a strong wind. */
  wind(): number
  /** What the last hours left on the ground (0…1 each): water, fresh snow, rime. Read it, don't keep it. */
  ground(): Readonly<Ground>
}

declare module '@sdk' {
  interface Registries {
    'weather:types': WeatherDef
  }
  interface Services {
    'weather:forecast': WeatherForecast
  }
  interface GameEvents {
    'weather:changed': { id: string }
  }
  interface GameHooks {
    /** How misty it is where the player is (0…1): a place may add its own mist to the day's. */
    'weather:mist': { value: number; ctx: Record<string, never> }
  }
}
const NO_CTX: Record<string, never> = {}

const TypeSchema = z.looseObject({
  id: z.string(),
  tags: z.array(z.string()).optional(),
  name: z.string(),
  icon: z.string().default('☀️'),
  night: z.object({ name: z.string(), icon: z.string() }).optional(),
  codes: z.array(z.number()).default([]),
  weights: z.record(z.string(), z.number()).default({}),
  hours: z.array(z.tuple([z.number(), z.number(), z.number()])).default([]),
  light: z.object({ sun: z.number().default(1), ambient: z.number().default(1), tint: z.string().optional(), tintAmount: z.number().default(0) }).prefault({}),
  precipitation: z.enum(['none', 'rain', 'snow']).default('none'),
  intensity: z.number().min(0).max(4).default(1),
  mist: z.number().min(0).max(1).default(0),
  lightning: z.boolean().default(false),
  wind: z.number().min(0).max(1.5).default(0.25),
  frost: z.number().min(0).max(1).default(0),
  clouds: z.number().min(0).max(1).default(0),
  waters: z.boolean().default(false),
})

const Config = z.object({
  /** Force a weather id ('' = follow the forecast). */
  force: z.string().default(''),
  /** Seconds to blend between two weathers. */
  blend: z.number().min(0.5).max(60).default(8).meta({ step: 0.5 }),
  rainDrops: z.number().int().min(0).max(4000).default(1300).meta({ label: 'rain drops', step: 50 }),
  /** A streak of rain: how thick and long (blocks), how opaque. */
  rainWidth: z.number().min(0.001).max(0.05).default(0.007).meta({ label: 'rain width', step: 0.001 }),
  rainLength: z.number().min(0.05).max(3).default(0.62).meta({ label: 'rain length', step: 0.05 }),
  rainOpacity: z.number().min(0).max(1).default(0.3).meta({ label: 'rain opacity', step: 0.01 }),
  snowFlakes: z.number().int().min(0).max(4000).default(2000).meta({ label: 'snow flakes', step: 50 }),
  /** The smallest and the largest flake (blocks across); most are small. */
  flakeSmall: z.number().min(0.005).max(0.3).default(0.022).meta({ label: 'small flakes', step: 0.002 }),
  flakeLarge: z.number().min(0.005).max(0.3).default(0.06).meta({ label: 'large flakes', step: 0.005 }),
  /** Crowns of drops bursting on the ground, a second in a plain rain. */
  crowns: z.number().min(0).max(1000).default(260).meta({ label: 'splash crowns', step: 10 }),
  rainVolume: z.number().min(0).max(1).default(0.28).meta({ label: 'rain volume', step: 0.01 }),
  /** Rain heard from inside a room: on the roof, duller (Hz the hiss is cut at) and this loud. */
  rainIndoors: z.number().min(0).max(1).default(0.45).meta({ label: 'rain indoors', step: 0.01 }),
  rainMuffle: z.number().min(100).max(3000).default(520).meta({ label: 'rain muffle (Hz)', step: 10 }),
  windVolume: z.number().min(0).max(1).default(0.2).meta({ label: 'wind volume', step: 0.01 }),
  mist: z.number().min(0).max(1).default(0.7).meta({ label: 'mist opacity', step: 0.01 }),
  /** The same where the engine lays the mist itself: stray wisps over it. */
  mistWisps: z.number().min(0).max(1).default(0).meta({ label: 'mist wisps', step: 0.01 }),
  /** Brightness of lightning (0 = none). */
  lightning: z.number().min(0).max(3).default(0.9).meta({ step: 0.05 }),
  /** Seconds between flashes: from, to. */
  flashFrom: z.number().min(1).max(120).default(7).meta({ label: 'flash from (s)', step: 1 }),
  flashTo: z.number().min(1).max(240).default(24).meta({ label: 'flash to (s)', step: 1 }),
  /** Crowns keep dripping after the rain: drops a second from one tree while its ground is soaked, how far
   * from the trunk they land (blocks), how far from the camera trees drip, and the most drops a second in all. */
  drip: z
    .object({
      perTree: z.number().min(0).max(4).default(0.5).meta({ label: 'drops per tree', step: 0.05 }),
      reach: z.number().min(0.3).max(3).default(1.3).meta({ label: 'reach', step: 0.1 }),
      range: z.number().min(4).max(40).default(14).meta({ label: 'range', step: 1 }),
      /** How far from the trunk a crown keeps the ground damp (blocks). */
      shade: z.number().min(0.5).max(5).default(2.6).meta({ label: 'shade', step: 0.1 }),
      most: z.number().min(0).max(200).default(40).meta({ label: 'most', step: 5 }),
    })
    .prefault({}),
  /** Roofs shed their water at fixed points round a building: drops a second from one point in a plain rain,
   * blocks between points and out from the wall, how high the eave is (share of the building's height), what
   * counts as a building (cells of footprint, blocks tall), how far from the camera they drip, the most drops
   * a second in all, and how fast a drop falls (blocks a second squared). */
  eaves: z
    .object({
      perPoint: z.number().min(0).max(6).default(1.4).meta({ label: 'drops per point', step: 0.1 }),
      step: z.number().min(0.5).max(6).default(1.6).meta({ step: 0.1 }),
      over: z.number().min(0).max(1.5).default(0.35).meta({ step: 0.05 }),
      height: z.number().min(0.1).max(1).default(0.62).meta({ step: 0.02 }),
      building: z.number().int().min(2).max(64).default(6).meta({ step: 1 }),
      tall: z.number().min(1).max(12).default(3).meta({ step: 1 }),
      range: z.number().min(4).max(40).default(16).meta({ step: 1 }),
      most: z.number().min(0).max(120).default(30).meta({ step: 5 }),
      gravity: z.number().min(2).max(40).default(14).meta({ step: 1 }),
    })
    .prefault({}),
  /** Area around the camera where it rains (blocks). */
  radius: z.number().min(4).max(40).default(15).meta({ step: 1 }),
  /** What weather leaves on the ground: per hour of plain rain or snow (see ground.ts). */
  ground: z
    .object({
      /** How many of the last hours still show. */
      hours: z.number().int().min(1).max(96).default(36).meta({ step: 1 }),
      soak: z.number().min(0).max(8).default(1.4).meta({ label: 'gets wet', step: 0.1 }),
      dry: z.number().min(0).max(4).default(0.22).meta({ label: 'dries', step: 0.02 }),
      dryInSun: z.number().min(0).max(4).default(0.3).meta({ label: 'dries in sun', step: 0.02 }),
      /** Sand dries this many times faster; the ground under crowns and by walls this much of the usual speed. */
      dryOpen: z.number().min(1).max(6).default(2.5).meta({ label: 'sand dries ×', step: 0.1 }),
      dryShade: z.number().min(0.05).max(1).default(0.2).meta({ label: 'shelter dries ×', step: 0.05 }),
      pile: z.number().min(0).max(4).default(0.4).meta({ label: 'snow piles up', step: 0.02 }),
      melt: z.number().min(0).max(4).default(0.05).meta({ label: 'snow melts', step: 0.01 }),
      meltInRain: z.number().min(0).max(4).default(0.35).meta({ label: 'melts in rain', step: 0.01 }),
      rime: z.number().min(0).max(8).default(1.5).meta({ label: 'rime grows', step: 0.1 }),
      thaw: z.number().min(0).max(8).default(0.6).meta({ label: 'rime thaws', step: 0.05 }),
      slush: z.number().min(0).max(4).default(0.12).meta({ label: 'lasting snow thaws in rain', step: 0.01 }),
      slushInMild: z.number().min(0).max(4).default(0.04).meta({ label: '…in mild air', step: 0.01 }),
      freeze: z.number().min(0).max(4).default(0.05).meta({ label: '…freezes over', step: 0.01 }),
      /** °C: thawing starts, and is at its fullest. */
      mildFrom: z.number().min(-20).max(20).default(2).meta({ label: 'mild from (°C)', step: 0.5 }),
      mildFull: z.number().min(-20).max(40).default(10).meta({ label: 'mild full (°C)', step: 0.5 }),
      /** The clock moved this far at once (minutes): a jump in time, the new weather is there at once. */
      jump: z.number().min(5).max(600).default(45).meta({ label: 'time jump (min)', step: 5 }),
    })
    .prefault({}),
  /** Real weather: how the amounts of the forecast turn into drops, wind and light. */
  real: z
    .object({
      /** Share of drops for the lightest rain, plus this per mm (cm of snow) an hour, up to `most`. */
      least: z.number().min(0).max(2).default(0.35).meta({ step: 0.05 }),
      perMm: z.number().min(0).max(2).default(0.35).meta({ label: 'per mm', step: 0.05 }),
      most: z.number().min(0.2).max(4).default(2).meta({ step: 0.1 }),
      /** km/h that count as a strong wind; from `windyFrom` a dry day is called windy. */
      strongWind: z.number().min(5).max(150).default(50).meta({ label: 'strong wind (km/h)', step: 1 }),
      windyFrom: z.number().min(5).max(150).default(34).meta({ label: 'windy from (km/h)', step: 1 }),
      windyType: z.string().default('weather:windy'),
      /** Share of the sun a full cover of cloud takes on a dry day. */
      cloudShade: z.number().min(0).max(1).default(0.58).meta({ label: 'cloud shade', step: 0.02 }),
      /** Where the place comes from: asked in turn until one knows. */
      placeUrls: z.array(z.string()).default(['https://ipwho.is/?fields=success,city,latitude,longitude', 'https://get.geojs.io/v1/ip/geo.json']),
      forecastUrl: z
        .string()
        .default(
          'https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&hourly=weather_code,precipitation,snowfall,cloud_cover,wind_speed_10m,temperature_2m&past_days=3&forecast_days=3&timeformat=unixtime',
        ),
      /** The place is rounded to this many degrees before it is kept or sent. */
      placeStep: z.number().min(0.01).max(2).default(0.1).meta({ label: 'place step°', step: 0.01 }),
      placeHours: z.number().min(1).max(240).default(24).meta({ label: 'keep place (h)', step: 1 }),
      retryMinutes: z.number().min(1).max(240).default(10).meta({ label: 'retry (min)', step: 1 }),
      timeout: z.number().min(1).max(60).default(8).meta({ label: 'timeout (s)', step: 1 }),
    })
    .prefault({}),
})
type Config = z.infer<typeof Config>

const OPTION = 'weather:source'
const CACHE = 'cl-weather'
/** Days whose rain is remembered (with the island). */
const REMEMBER = 60

/** Everything about the weather that eases from one to the next. */
interface Look {
  sun: number
  ambient: number
  tint: number
  rain: number
  snow: number
  mist: number
  wind: number
}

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
        if (!wanted()) return 'Остров сам решает, какая погода. Игра не обращается к сети за погодой.'
        const at = live.updatedAt
        const where = live.place ? live.place.name || 'место рядом с вами' : ''
        const when = at ? new Date(at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : ''
        const now = at && where ? `Сейчас: ${where}, обновлено в ${when}. ` : 'Погоды из сети пока нет — остров показывает свою. '
        return `${now}Город определяется примерно, по интернет-адресу (сервисы ipwho.is и geojs.io), хранится только в этом браузере и не попадает в сохранения. Прогноз: Open-Meteo.com.`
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
    const own = (hour: number, day = api.time.dayIndex) => weatherAt(all(), api.world.seed, day, hour, api.time.season)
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
      const night = api.time.hour < 6 || api.time.hour >= 19
      const temp = moment ? Math.round(moment.temp) : null
      const s = shown.value
      if (s?.def !== def || s.night !== night || s.temp !== temp) shown.value = { def, night, temp }
      if (def.id === current?.id) return
      current = def
      api.events.emit('weather:changed', { id: def.id })
    }

    api.services.provide('weather:forecast', {
      current: () => current,
      rainedOn: (day) => (cfg.force ? !!types.get(cfg.force)?.waters : (rained.get(day) ?? rainedOn(all(), api.world.seed, day, api.time.season))),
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
    const cover = { wet: 0, wetOpen: 0, wetShade: 0, frost: 0, rain: 0, overcast: 0, mist: 0 }
    let flashIn = cfg.flashFrom
    let thunderIn = -1
    api.systems.add({
      id: 'weather',
      phase: 'render',
      run: ({ dt }) => {
        if ((checkIn -= dt) <= 0) {
          checkIn = 1
          if (wanted() && live.due(Date.now()) && navigator.onLine !== false) void refresh()
          check()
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
        // (half the sun hidden: as grey as it gets)
        cover.overcast = Math.min(1, Math.max(0, 1 - look.sun) * 2) * out
        cover.mist = look.mist * out
        api.render.weather.set(cover)
        fx.update(dt, look, out, ground.wetShade, ground.snow)
      },
    })
    api.config.onChange(() => (checkIn = 0))
    api.events.on('session:started', () => {
      fresh = true
      current = undefined
      checkIn = 0
      learn()
    })
    api.onDispose(() => {
      api.render.weather.wind(1)
      api.render.weather.set({ wet: 0, wetOpen: 0, wetShade: 0, frost: 0, rain: 0, overcast: 0, mist: 0 })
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
    try {
      api.registry('daily:sections').register({
        id: 'weather:today',
        order: 10,
        line: () => {
          const parts: Array<[string, WeatherDef | undefined]> = [
            ['утром', atHour(8)],
            ['днём', atHour(13)],
            ['вечером', atHour(19)],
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
              ? `Весь день ${groups[0]![1].name.toLowerCase()}`
              : groups.map(([w, d]) => `${w.join(' и ')} ${d.name.toLowerCase()}`).join(', ')
          return { icon: (current ?? groups[0]![1]).icon, text: text[0]!.toUpperCase() + text.slice(1) + '.' }
        },
      })
    } catch {
      // no daily notes
    }
    api.commands.register({
      name: 'weather',
      description:
        'Погода: weather (сейчас и на сегодня) · weather <id> (зафиксировать) · weather auto · weather dried <часы | off> (земля через столько часов после ливня)',
      usage: '[id | auto | dried <hours | off>]',
      run: ([id, arg]) => {
        if (id === 'dried') {
          const h = Number(arg)
          if (arg !== 'off' && !(h >= 0 && h <= DRIED_MOST)) throw new Error('weather dried <часы | off>')
          dried = arg === 'off' ? null : h
        } else if (id === 'auto') {
          cfg.force = ''
          dried = null
        } else if (id) {
          dried = null
          const full = id.includes(':') ? id : `weather:${id}`
          if (!types.has(full)) throw new Error(`нет погоды "${id}": ${types.ids().join(', ')}`)
          cfg.force = full
        }
        checkIn = 0
        check()
        const now = api.time.now()
        const mine = dayWeather(all(), api.world.seed, now.dayIndex, now.season)
        const day = mine.map((t, h) => `${String(h).padStart(2, '0')} ${(atHour(h) ?? t)?.icon ?? '?'}`).join('  ')
        return `сейчас: ${choose()?.name ?? '?'}${cfg.force ? ' (зафиксировано)' : moment ? ' (как за окном)' : ' (своя у острова)'}\nсегодня: ${day}\nземля: вода ${ground.wet.toFixed(2)} (песок ${ground.wetOpen.toFixed(2)}, укрытие ${ground.wetShade.toFixed(2)}) · свежий снег ${ground.snow.toFixed(2)} · талость ${ground.thawed.toFixed(2)} · иней ${ground.frost.toFixed(2)}`
      },
    })
  },
})

/** Hours of plain rain before `weather dried` starts counting, and the most hours it counts. */
const DOWNPOUR = 3
const DRIED_MOST = 96

/** The hiss of rain outdoors (Hz, the band its noise is filtered to). */
const RAIN_HISS = 1700

const KEYS = ['sun', 'ambient', 'tint', 'rain', 'snow', 'mist', 'wind'] as const satisfies ReadonlyArray<keyof Look>

function WeatherPill({ shown }: { shown: ReturnType<typeof signal<{ def: WeatherDef; night: boolean; temp: number | null } | undefined>> }) {
  const s = shown.value
  if (!s) return null
  const face = (s.night && s.def.night) || s.def
  return (
    <ui.Pill>
      <span>{face.icon}</span>
      <span>{face.name}</span>
      {s.temp !== null && <span style={{ color: 'var(--ui-text-soft)' }}>{s.temp > 0 ? `+${s.temp}` : s.temp < 0 ? `−${-s.temp}` : '0'}°</span>}
    </ui.Pill>
  )
}

type Three = PluginApi['render']['three']

/** Rain streaks, snow flakes and drifting mist around the camera, with their sounds. */
class Precipitation {
  private rain: Field
  private snow: Field
  private mist: Mist
  private crowns: Crowns
  private rainSound: LoopHandle | null = null
  private windSound: LoopHandle | null = null
  private soundIn = 0
  /** How rain and snow move this frame (reused). */
  private readonly rainMotion = { fall: 15, drift: 0, sway: 0 }
  private readonly snowMotion = { fall: 1.6, drift: 0, sway: 0.6 }
  private splashIn = 0
  private time = 0
  /** Trees near enough to drip (x, z of each; refilled now and then), and the drops they owe. */
  private readonly dripping: number[] = []
  private drippingIn = 0
  private dripOwed = 0
  /** The ground the crowns shelter (see shelter.ts), which trees it was drawn for, and when to look again. */
  private shelter: { sizeX: number; sizeZ: number; data: Uint8Array } | null = null
  private shelterOf = ''
  private shelterIn = 0
  /** Where the roofs drip (x, z and the eave's height of each point; drawn with the shelter), the drops they owe and the drops themselves. */
  private readonly eavesAt: number[] = []
  private readonly eaveXZ: number[] = []
  private eaveOwed = 0
  /** How many of the points are near the camera (counted now and then). */
  private eavesNear = 0
  private eavesNearIn = 0
  private eaveDrops: EaveDrops

  constructor(
    private api: PluginApi,
    private cfg: Config,
  ) {
    const T = api.render.three
    this.rain = new Field(api, new T.BoxGeometry(1, 1, 1), '#dbe8f4', cfg.rainOpacity, 4000)
    this.snow = new Field(api, new T.IcosahedronGeometry(0.5, 0), '#f4f8ff', 0.62, 4000, true)
    this.mist = new Mist(api)
    this.crowns = new Crowns(api)
    this.eaveDrops = new EaveDrops(api, (x, z) => this.crowns.at(x, z))
    api.onDispose(() => {
      api.render.ground.mask('shelter', null)
      this.rainSound?.stop()
      this.windSound?.stop()
    })
  }

  /** `out` = 1 outdoors, 0 in a room (nothing falls there, little is heard); `wetShade` — how wet the ground under the crowns still is, `snow` — how much fresh snow lies. */
  update(dt: number, look: Look, out: number, wetShade: number, snow: number): void {
    this.time += dt
    const c = this.api.render.camera.target
    const r = this.cfg.radius
    // (the island's gust passing over the camera: rain and snow slant with it)
    const gust = look.wind * this.api.render.weather.gust(c.x, c.z)
    this.rain.shape(this.cfg.rainWidth, this.cfg.rainLength, this.cfg.rainOpacity)
    this.rainMotion.drift = 0.5 + gust * 5
    this.rain.update(dt, Math.round(this.cfg.rainDrops * look.rain * out), c, r, this.rainMotion)
    this.snow.sizes(this.cfg.flakeSmall, this.cfg.flakeLarge)
    this.snowMotion.drift = 0.15 + gust * 2.4
    this.snow.update(dt, Math.round(this.cfg.snowFlakes * look.snow * out), c, r, this.snowMotion)
    this.mist.update(dt, look.mist * (this.api.render.weather.drawsMist ? this.cfg.mistWisps : this.cfg.mist) * out, c, 0.25 + gust * 1.5)

    if (this.api.audio.ready && (this.soundIn -= dt) <= 0) {
      this.soundIn = 0.2
      const heard = out ? 1 : 0.3
      this.rainSound ??= this.api.audio.loop({ wave: 'noise', filter: { type: 'bandpass', freq: RAIN_HISS, q: 0.45 } })
      // inside, the rain drums on the roof: duller, a little quieter
      this.rainSound?.setGain(this.cfg.rainVolume * Math.min(1.6, look.rain) * (out ? 1 : this.cfg.rainIndoors), 1.2)
      this.rainSound?.setFilter(out ? RAIN_HISS : this.cfg.rainMuffle, 1.2)
      this.windSound ??= this.api.audio.loop({ wave: 'noise', filter: { type: 'bandpass', freq: 420, q: 1.1 } })
      this.windSound?.setGain(this.cfg.windVolume * Math.max(0, look.wind - 0.35) * heard * (0.7 + 0.3 * Math.sin(this.time * 0.9)), 1)
      this.windSound?.setFilter(340 + 260 * gust, 1)
    }
    // drops burst on the ground all round, a few kick up more
    this.crowns.update(dt, look.rain * out * this.cfg.crowns, c, r * 0.7)
    if ((this.shelterIn -= dt) <= 0) this.shade()
    this.eave(dt, eaveRate(wetShade, look.rain, out, this.cfg.eaves.perPoint, snow), c)
    this.drip(dt, dripRate(wetShade, look.rain, out, this.cfg.drip.perTree, snow), c)
    const rain = look.rain * out
    if (rain > 0.2 && (this.splashIn -= dt) <= 0) {
      this.splashIn = 0.06 / rain
      const x = c.x + (Math.random() * 2 - 1) * r * 0.6
      const z = c.z + (Math.random() * 2 - 1) * r * 0.6
      const y = this.api.world.surfaceY(x, z)
      if (y > 0) this.api.fx.burst('core:splash', { x, y: y - 0.1, z }, { amount: 0.25, scale: 0.6 })
    }
  }

  /** Draw the shelter of the crowns again if trees came, went or the island changed (looked at now and then). */
  private shade(): void {
    this.shelterIn = SHELTER_EVERY
    // (the map is the island's: in a room or on an islet it is kept as it was)
    if (this.api.interiors.current !== null) return
    const { sizeX, sizeZ } = this.api.world
    if (!sizeX || !sizeZ) return
    let count = 0
    let sum = 0
    for (const e of this.api.entities.world.with(...DRIPPERS)) {
      if (e.tree.stage < GROWN) continue
      count++
      sum += e.transform.x * 31 + e.transform.z * 17
    }
    const ev = this.cfg.eaves
    for (const e of this.api.entities.world.with(...ROOFED)) {
      if (!this.roofed(e.blocker)) continue
      count++
      sum += e.transform.x * 13 + e.transform.z * 7 + (e.blocker.w ?? 1) * 3 + (e.blocker.d ?? 1)
    }
    const of = `${sizeX} ${sizeZ} ${count} ${sum} ${this.cfg.drip.shade} ${ev.step} ${ev.over} ${ev.height} ${ev.building} ${ev.tall}`
    if (of === this.shelterOf) return
    this.shelterOf = of
    if (!this.shelter || this.shelter.sizeX !== sizeX || this.shelter.sizeZ !== sizeZ) this.shelter = { sizeX, sizeZ, data: new Uint8Array(sizeX * sizeZ) }
    else this.shelter.data.fill(0)
    for (const e of this.api.entities.world.with(...DRIPPERS))
      if (e.tree.stage >= GROWN) stampCrown(this.shelter.data, sizeX, sizeZ, e.transform.x, e.transform.z, this.cfg.drip.shade)
    // buildings: a damp seam at the foot of their walls, and the points their eaves drip at
    this.eavesAt.length = 0
    for (const e of this.api.entities.world.with(...ROOFED)) {
      if (!this.roofed(e.blocker)) continue
      const w = e.blocker.w ?? 1
      const d = e.blocker.d ?? 1
      const x0 = Math.floor(e.transform.x - w / 2 + 0.001)
      const z0 = Math.floor(e.transform.z - d / 2 + 0.001)
      stampWalls(this.shelter.data, sizeX, sizeZ, x0, z0, w, d)
      this.eaveXZ.length = 0
      eavePoints(x0, z0, w, d, ev.step, ev.over, this.eaveXZ)
      for (let i = 0; i < this.eaveXZ.length; i += 2) this.eavesAt.push(this.eaveXZ[i]!, this.eaveXZ[i + 1]!, e.transform.y + (e.blocker.h ?? 1) * ev.height)
    }
    this.api.render.ground.mask('shelter', this.shelter)
    this.api.render.ground.maskChanged('shelter')
  }

  /** Is this a building with a roof to drip from? */
  private roofed(b: { w?: number; d?: number; h?: number; loose?: boolean }): boolean {
    return !b.loose && (b.w ?? 1) * (b.d ?? 1) >= this.cfg.eaves.building && (b.h ?? 1) >= this.cfg.eaves.tall
  }

  /** The eaves near the camera drip, each point into its own spot: `rate` drops a second from each. */
  private eave(dt: number, rate: number, c: { x: number; z: number }): void {
    this.eaveDrops.update(dt)
    const points = this.eavesAt.length / 3
    if (rate <= 0 || !points || this.api.render.weather.detail < 2 || this.api.interiors.current !== null) {
      this.eaveOwed = 0
      return
    }
    const ev = this.cfg.eaves
    if ((this.eavesNearIn -= dt) <= 0) {
      this.eavesNearIn = 1
      this.eavesNear = 0
      for (let i = 0; i < this.eavesAt.length; i += 3)
        if (Math.abs(this.eavesAt[i]! - c.x) <= ev.range && Math.abs(this.eavesAt[i + 1]! - c.z) <= ev.range) this.eavesNear++
    }
    if (!this.eavesNear) return
    this.eaveOwed = Math.min(EAVE_BURST, this.eaveOwed + Math.min(ev.most, rate * this.eavesNear) * dt)
    for (; this.eaveOwed >= 1; this.eaveOwed--) {
      // (one of those in sight: a few tries find it, or this drop is let go)
      for (let n = 0; n < EAVE_TRIES; n++) {
        const i = Math.floor(Math.random() * points) * 3
        const x = this.eavesAt[i]!
        const z = this.eavesAt[i + 1]!
        if (Math.abs(x - c.x) > ev.range || Math.abs(z - c.z) > ev.range) continue
        const y = this.api.world.surfaceY(x, z)
        if (y > 0) this.eaveDrops.spawn(x, this.eavesAt[i + 2]!, z, y + this.api.render.ground.lift(x, z), ev.gravity)
        break
      }
    }
  }

  /** Crowns near the camera keep dripping: `rate` drops a second from each. */
  private drip(dt: number, rate: number, c: { x: number; z: number }): void {
    if (rate <= 0 || this.api.render.weather.detail < 2) {
      this.dripOwed = 0
      return
    }
    const d = this.cfg.drip
    if ((this.drippingIn -= dt) <= 0) {
      this.drippingIn = 1
      this.dripping.length = 0
      for (const e of this.api.entities.world.with(...DRIPPERS)) {
        const t = e.transform
        if (e.tree.stage >= GROWN && Math.abs(t.x - c.x) <= d.range && Math.abs(t.z - c.z) <= d.range) this.dripping.push(t.x, t.z)
      }
    }
    const trees = this.dripping.length / 2
    if (!trees) return
    this.dripOwed = Math.min(CROWNS, this.dripOwed + Math.min(d.most, rate * trees) * dt)
    for (; this.dripOwed >= 1; this.dripOwed--) {
      const i = Math.floor(Math.random() * trees) * 2
      const a = Math.random() * Math.PI * 2
      const far = Math.sqrt(Math.random()) * d.reach
      this.crowns.at(this.dripping[i]! + Math.cos(a) * far, this.dripping[i + 1]! + Math.sin(a) * far)
    }
  }
}

/** The growth stage from which a tree has a crown (younger ones neither shelter nor drip). */
const GROWN = 2

/** Seconds between looks at whether the trees changed. */
const SHELTER_EVERY = 2

/** Component names of what may have a roof. */
const ROOFED = ['blocker', 'transform'] as const

/** The most eave drops owed at once, and tries at finding a drip point near the camera for one. */
const EAVE_BURST = 8
const EAVE_TRIES = 6

/** Component names of what drips after the rain. */
const DRIPPERS = ['tree', 'transform'] as const

/** Little crowns of water where drops hit the ground: one draw, each reused when it is over. */
class Crowns {
  private readonly mesh: InstanceType<Three['InstancedMesh']>
  private readonly born: InstanceType<Three['InstancedBufferAttribute']>
  private readonly m: InstanceType<Three['Matrix4']>
  private readonly now = { value: 0 }
  private next = 0
  private owed = 0
  /** When the last one was born. */
  private last = -9

  constructor(private api: PluginApi) {
    const T = api.render.three
    this.m = new T.Matrix4()
    // droplets thrown out in a ring, each a tiny triangle; `out` says which way it flies
    const pos: number[] = []
    const out: number[] = []
    for (let i = 0; i < CROWN_DROPS; i++) {
      const a = (i / CROWN_DROPS) * Math.PI * 2
      for (const [x, y] of [
        [-0.016, 0],
        [0.016, 0],
        [0, 0.05],
      ] as const) {
        pos.push(-Math.sin(a) * x, y, Math.cos(a) * x)
        out.push(Math.cos(a), Math.sin(a))
      }
    }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    geo.setAttribute('out2', new T.Float32BufferAttribute(out, 2))
    this.born = new T.InstancedBufferAttribute(new Float32Array(CROWNS).fill(-9), 1)
    this.born.setUsage(T.DynamicDrawUsage)
    geo.setAttribute('born', this.born)
    const mat = new T.MeshBasicMaterial({ color: '#dce9f2', transparent: true, opacity: 0.5, depthWrite: false, side: T.DoubleSide })
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uNow = this.now
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 out2;\nattribute float born;\nuniform float uNow;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
        float life = (uNow - born) / ${CROWN_LIFE.toFixed(2)};
        transformed *= life < 1.0 ? 1.0 - life * life : 0.0;
        transformed.xz += out2 * 0.13 * life * step(life, 1.0);
        transformed.y += 0.42 * life * (1.0 - life) * step(life, 1.0);`,
        )
    }
    mat.customProgramCacheKey = () => 'rain-crowns'
    this.mesh = api.render.add(new T.InstancedMesh(geo, api.render.stylize(mat), CROWNS))
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    api.onDispose(() => {
      geo.dispose()
      mat.dispose()
    })
  }

  /** One where a drop hits the ground at (x, z), if it is ground. */
  at(x: number, z: number): void {
    const w = this.api.world
    // (not into open water: it draws its own rings)
    const y = w.surfaceY(x, z)
    if (y <= 0 || w.blockerAt(Math.floor(x), Math.floor(z)) || w.getBlock(Math.floor(x), y, Math.floor(z)) !== w.AIR) return
    const i = this.next
    this.next = (i + 1) % CROWNS
    this.mesh.setMatrixAt(i, this.m.makeTranslation(x, y + this.api.render.ground.lift(x, z), z))
    this.born.setX(i, this.now.value)
    this.last = this.now.value
    this.mesh.visible = true
    this.mesh.instanceMatrix.needsUpdate = true
    this.born.needsUpdate = true
  }

  /** `rate` of them a second, within `r` of `c`. */
  update(dt: number, rate: number, c: { x: number; z: number }, r: number): void {
    this.now.value += dt
    if (rate <= 1) {
      // (its last ones, and the crowns' own drops, play out)
      this.mesh.visible = this.now.value - this.last < CROWN_LIFE
      return
    }
    this.mesh.visible = true
    this.owed = Math.min(CROWNS, this.owed + rate * dt)
    for (; this.owed >= 1; this.owed--) this.at(c.x + (Math.random() * 2 - 1) * r, c.z + (Math.random() * 2 - 1) * r)
  }
}
const CROWNS = 160
const CROWN_DROPS = 7
const CROWN_LIFE = 0.34

/** Soft white wisps drifting low over the ground around the camera. */
class Mist {
  private wisps: Array<{ sprite: InstanceType<Three['Sprite']>; x: number; z: number; y: number; phase: number }> = []
  private time = 0

  constructor(api: PluginApi) {
    const T = api.render.three
    const c = document.createElement('canvas')
    c.width = 128
    c.height = 64
    const g = c.getContext('2d')!
    const grad = g.createRadialGradient(64, 32, 0, 64, 32, 62)
    grad.addColorStop(0, 'rgba(255,255,255,0.5)')
    grad.addColorStop(0.5, 'rgba(255,255,255,0.34)')
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    g.setTransform(1, 0, 0, 0.5, 0, 16)
    g.fillStyle = grad
    g.fillRect(0, -64, 128, 192)
    const tex = new T.CanvasTexture(c)
    api.onDispose(() => tex.dispose())
    for (let i = 0; i < COUNT; i++) {
      const sprite = api.render.add(new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, opacity: 0 })))
      sprite.scale.set(11 + Math.random() * 6, 4.5 + Math.random() * 2, 1)
      sprite.renderOrder = 20
      sprite.visible = false
      this.wisps.push({
        sprite,
        x: (((i % COLUMNS) + Math.random()) / COLUMNS) * REACH * 2 - REACH,
        z: ((Math.floor(i / COLUMNS) + Math.random()) / (COUNT / COLUMNS)) * REACH * 2 - REACH,
        y: Math.random() * 2,
        phase: Math.random() * 6,
      })
    }
  }

  update(dt: number, opacity: number, c: { x: number; y: number; z: number }, speed: number): void {
    this.time += dt
    for (const w of this.wisps) {
      w.sprite.visible = opacity > 0.004
      if (!w.sprite.visible) continue
      // positions are kept around the camera: what leaves on one side comes back on the other
      w.x = wrap(w.x + speed * dt, c.x)
      w.z = wrap(w.z + speed * 0.35 * dt, c.z)
      const away = Math.max(Math.abs(w.x - c.x), Math.abs(w.z - c.z)) / REACH
      const edge = Math.max(0, 1 - away)
      // none over the player
      const clear = Math.min(1, Math.max(0, (away - CLEAR) / CLEAR))
      w.sprite.material.opacity = opacity * clear * Math.min(1, edge * 3) * (0.75 + 0.25 * Math.sin(this.time * 0.4 + w.phase))
      w.sprite.position.set(w.x, c.y + w.y, w.z)
    }
  }
}
const COUNT = 30
const REACH = 16
/** Wisps thin out this near the middle (a share of the reach), and are full twice as far. */
const CLEAR = 0.12
/** They are strewn evenly, one to a cell of so many columns. */
const COLUMNS = 6
const wrap = (v: number, around: number) => around + ((((v - around + REACH) % (REACH * 2)) + REACH * 2) % (REACH * 2)) - REACH

/** Drops nearer to the eye than this (blocks) are drawn no bigger. */
const NEAR_DROPS = 11

class Field {
  private mesh: InstanceType<Three['InstancedMesh']>
  private pos: Float32Array
  private phase: Float32Array
  private material: InstanceType<Three['MeshBasicMaterial']>
  private m: InstanceType<Three['Matrix4']>
  private streak: InstanceType<Three['Matrix4']>
  private time = 0

  constructor(
    api: PluginApi,
    geo: NonNullable<ConstructorParameters<Three['InstancedMesh']>[0]>,
    color: string,
    opacity: number,
    private max: number,
    private varyScale = false,
  ) {
    const T = api.render.three
    const basic = new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })
    // close to the eye a drop stays as thin as the others: no thick bars across the picture
    basic.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        transformed *= clamp(-(modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).z / ${NEAR_DROPS.toFixed(1)}, 0.0, 1.0);`,
      )
    }
    basic.customProgramCacheKey = () => 'falling'
    this.material = api.render.stylize(basic)
    this.mesh = api.render.add(new T.InstancedMesh(geo, this.material, max))
    this.mesh.count = 0
    this.mesh.frustumCulled = false
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.pos = new Float32Array(max * 3).fill(NaN)
    this.phase = new Float32Array(max).map(() => Math.random() * Math.PI * 2)
    this.m = new T.Matrix4()
    this.streak = new T.Matrix4()
  }

  private small = 1
  private large = 1

  /** The smallest and the largest (blocks across). */
  sizes(small: number, large: number): void {
    this.small = small
    this.large = large
  }

  /** How thick and long each is, and how opaque. */
  shape(width: number, length: number, opacity: number): void {
    this.streak.makeScale(width, length, width)
    this.material.opacity = opacity
  }

  update(dt: number, count: number, c: { x: number; y: number; z: number }, r: number, motion: { fall: number; drift: number; sway: number }): void {
    this.time += dt
    const n = Math.min(this.max, count)
    this.mesh.count = n
    if (!n) return
    // streaks lean the way they fall
    if (!this.varyScale) this.m.makeRotationZ(Math.atan2(motion.drift, motion.fall)).multiply(this.streak)
    const top = c.y + (this.varyScale ? 14 : 10)
    const bottom = c.y - 3
    for (let i = 0; i < n; i++) {
      const o = i * 3
      let x = this.pos[o]!
      let y = this.pos[o + 1]!
      let z = this.pos[o + 2]!
      // (re)spawn: new particles start anywhere in the column, recycled ones at the top
      const away = Math.abs(x - c.x) > r || Math.abs(z - c.z) > r
      if (Number.isNaN(x) || y < bottom || away) {
        x = c.x + (Math.random() * 2 - 1) * r
        z = c.z + (Math.random() * 2 - 1) * r
        y = Number.isNaN(this.pos[o]!) || away ? bottom + Math.random() * (top - bottom) : top
      }
      y -= motion.fall * dt
      x += motion.drift * dt + Math.sin(this.time * 1.3 + this.phase[i]!) * motion.sway * dt
      this.pos[o] = x
      this.pos[o + 1] = y
      this.pos[o + 2] = z
      if (this.varyScale) {
        const k = 0.5 + 0.5 * Math.sin(this.phase[i]! * 3.7)
        const s = this.small + (this.large - this.small) * k * k * k
        this.m.makeScale(s, s, s)
        this.m.setPosition(x, y, z)
      } else {
        this.m.setPosition(x, y, z)
      }
      this.mesh.setMatrixAt(i, this.m)
    }
    this.mesh.instanceMatrix.needsUpdate = true
  }
}
