/**
 * The sky. The camera looks down at the island, so it shows in what it does to it: no two dawns and
 * dusks colour it alike, the shadows of clouds drift across the ground, and on some clear nights stars fall.
 * Showers are data (content/sky/sky.showers.json5); everything follows from the island and the date.
 */
import { definePlugin, registerStrings, t, z, type PluginApi, type RegistryEntry } from '@sdk'
import { dayOf } from '@shared/days'
import { darkness, goldenAt, nightOf, pickGlow, roll, showerOn, type Shower } from './events'
import { moonlight, seaGlowTonight } from './moon'

type Three = PluginApi['render']['three']
type ShowerDef = RegistryEntry & Shower

declare module '@sdk' {
  interface Services {
    'sky:observation': () => 'day' | 'clouds' | 'clear' | 'shower'
  }
  interface Registries {
    'sky:showers': ShowerDef
  }
  interface GameEvents {
    /** A shooting star crossed the sky. */
    'sky:meteor': Record<string, never>
  }
}

registerStrings('ru', {
  'sky.shower.name': 'Звездопад',
  'sky.shower.note': 'Ясной ночью загадайте желание.',
  'sky.shower': 'Сегодня ночью звездопад — если тучи не помешают.',
})
registerStrings('en', {
  'sky.shower.name': 'Shooting stars',
  'sky.shower.note': 'Make a wish on a clear night.',
  'sky.shower': 'Shooting stars tonight, if the clouds let us see them.',
})

const Day = z.tuple([z.number().int().min(1).max(12), z.number().int().min(1).max(31)])
const ShowerSchema = z.looseObject({
  id: z.string(),
  tags: z.array(z.string()).optional(),
  from: Day,
  to: Day,
  rate: z.number().min(0).max(60),
})

const Glow = z.object({ sun: z.string().meta({ color: true }), sky: z.string().meta({ color: true }) })
const Config = z.object({
  /** Dawn and dusk: their hours (of light: the sun up at 6, down at 18, see `api.time.sunHour`), how wide they are, how strongly they colour the light. */
  dawn: z.number().min(3).max(10).default(6.5).meta({ step: 0.1 }),
  dusk: z.number().min(15).max(22).default(18).meta({ step: 0.1 }),
  golden: z.number().min(0.2).max(5).default(1.8).meta({ label: 'golden width (h)', step: 0.1 }),
  glow: z.number().min(0).max(1).default(0.5).meta({ step: 0.05 }),
  /** The colours they come in: each day has one of these. */
  glows: z
    .array(Glow)
    .min(1)
    .default([
      { sun: '#ffb27a', sky: '#ffcaa6' },
      { sun: '#ff9d86', sky: '#f7b3c2' },
      { sun: '#ffd07a', sky: '#ffe0a8' },
      { sun: '#f0a0c8', sky: '#c9b4f2' },
    ]),
  /** Night: dark from and until (hours). */
  nightFrom: z.number().min(16).max(23).default(20).meta({ step: 0.1 }),
  nightUntil: z.number().min(2).max(9).default(5).meta({ step: 0.1 }),
  /** Share of nights, out of the yearly showers, when stars fall too, and how many a minute. */
  nights: z.number().min(0).max(1).default(0.12).meta({ step: 0.01 }),
  rate: z.number().min(0).max(60).default(4).meta({ label: 'stars a minute', step: 0.5 }),
  /** A shooting star: seconds in view, length and width (shares of the view), brightness, its flash on the island. */
  seconds: z.number().min(0.2).max(4).default(0.9).meta({ step: 0.05 }),
  length: z.number().min(0.05).max(1).default(0.32).meta({ step: 0.01 }),
  width: z.number().min(0.001).max(0.05).default(0.009).meta({ step: 0.001 }),
  bright: z.number().min(0).max(4).default(1.6).meta({ step: 0.1 }),
  flash: z.number().min(0).max(1).default(0.12).meta({ step: 0.01 }),
  /** How dark the shadows of passing clouds are (0 = none), and seconds for them to gather. */
  cloudShadow: z.number().min(0).max(1).default(0.6).meta({ label: 'cloud shadow', step: 0.02 }),
  cloudEase: z.number().min(0.1).max(60).default(8).meta({ label: 'clouds gather (s)', step: 0.5 }),
  /** Moonlight: the night's light at a new moon and at a full one (× its own), and the share of that the light from
   * all round takes (see moon.ts). */
  moon: z
    .object({
      dark: z.number().min(0.2).max(1).default(0.6).meta({ label: 'new moon light', step: 0.05 }),
      bright: z.number().min(1).max(2).default(1.25).meta({ label: 'full moon light', step: 0.05 }),
      ambient: z.number().min(0).max(1).default(0.4).meta({ label: 'moon on ambient', step: 0.05 }),
    })
    .prefault({}),
  /** The sea glowing in its surf: the share of nights it does, and how brightly (see moon.ts). */
  seaGlow: z
    .object({
      nights: z.number().min(0).max(1).default(0.1).meta({ label: 'glowing nights', step: 0.01 }),
      bright: z.number().min(0).max(2).default(1).meta({ label: 'glow', step: 0.05 }),
    })
    .prefault({}),
})
type Config = z.infer<typeof Config>

/** The weather's sun from which the night is clear enough for stars. */
const CLEAR = 0.6
/** (which nights the sea glows: a roll of its own) */
const GLOW_SALT = 7

export default definePlugin({
  id: 'sky',
  version: '0.1.0',
  description: 'Небо: рассветы и закаты, тени облаков, звездопады',
  optionalDependsOn: ['weather', 'daily', 'calendar'],

  setup(api) {
    const cfg = api.config.define(Config)
    const showers = api.createRegistry<ShowerDef>('sky:showers', ShowerSchema)
    const meteors = new Meteors(api, cfg)
    const weather = () => api.services.find('weather:forecast')?.current()

    /** Stars a minute on the night that began on `day` (the date of that evening). */
    const rateOf = (day: number, date: Date): number => {
      const s = showerOn(showers.all(), date.getMonth() + 1, date.getDate())
      return s ? s.rate : roll(api.world.seed, day, 3) < cfg.nights ? cfg.rate : 0
    }
    const evening = new Date()
    let forced = false
    /** (the sea glows tonight whatever the night: `sky glow`) */
    let glowing = false
    let rate = 0
    let clear = 1
    let check = 0
    /** 0…1: daylight; by night there are no cloud shadows (they would dim the lamps too). */
    let daylight = 1
    api.services.provide('sky:observation', () => {
      if (daylight >= 1) return 'day'
      const w = weather()
      if (w && (w.precipitation !== 'none' || w.light.sun < CLEAR)) return 'clouds'
      return rate > 0 ? 'shower' : 'clear'
    })
    const cover = { clouds: 0, cloudCover: 0, seaGlow: 0 }

    const sun = new api.render.three.Color()
    const sky = new api.render.three.Color()
    let glowKey = ''
    const moonLit = { sun: 1, ambient: 1 }
    api.hooks.tap('light:adjust', (st) => {
      if (!api.interiors.outdoors) return st
      const h = api.time.sunHour
      const morning = h < 12
      const k = goldenAt(h, morning ? cfg.dawn : cfg.dusk, cfg.golden) * cfg.glow * clear
      if (k > 0.002) {
        const key = `${api.time.dayIndex}${morning}${cfg.glows.length}`
        if (key !== glowKey) {
          glowKey = key
          const g = cfg.glows[pickGlow(api.world.seed, api.time.dayIndex, morning ? 1 : 2, cfg.glows.length)]!
          sun.set(g.sun)
          sky.set(g.sky)
        }
        st.sun.lerp(sun, k)
        st.background.lerp(sky, k)
        st.sky.lerp(sky, k * 0.35)
      }
      st.ambient *= 1 + meteors.flash * cfg.flash
      // the moon: brighter nights at full moon, dimmer at new, the shapes of things always readable
      const moon = moonlight(h, api.time.moon, cfg.moon, moonLit)
      st.sunIntensity *= moon.sun
      st.ambient *= moon.ambient
      return st
    })

    api.systems.add({
      id: 'sky',
      phase: 'render',
      run: ({ dt }) => {
        const out = api.interiors.outdoors
        const w = weather()
        if ((check -= dt) <= 0) {
          check = 0.5
          const h = api.time.sunHour
          const now = api.time.now()
          // (the night by the clock, as the day is: the hour of light passes midnight at another time)
          const night = nightOf(now.dayIndex, now.hour)
          evening.setTime(now.ms - (night === now.dayIndex ? 0 : 86_400_000))
          const dark = darkness(h, cfg.nightFrom, cfg.nightUntil)
          daylight = 1 - dark
          const seen = !w || (w.precipitation === 'none' && w.light.sun >= CLEAR)
          rate = forced ? 30 : out && seen ? rateOf(night, evening) * dark : 0
          cover.seaGlow = out ? seaGlowTonight(glowing ? 0 : roll(api.world.seed, night, GLOW_SALT), dark, api.time.moon, cfg.seaGlow) : 0
        }
        clear += ((w ? Math.min(1, w.light.sun) : 1) - clear) * Math.min(1, dt)
        const want = out ? (w?.clouds ?? 0) * cfg.cloudShadow * daylight : 0
        const ease = 1 - Math.exp((-3 / cfg.cloudEase) * dt)
        cover.clouds = out ? cover.clouds + (want - cover.clouds) * ease : 0
        cover.cloudCover = out ? cover.cloudCover + ((w?.cover ?? w?.clouds ?? 0) - cover.cloudCover) * ease : 0
        api.render.weather.set(cover)
        if (rate > 0 && Math.random() < (rate / 60) * dt) {
          meteors.fall()
          api.audio.play('sky:meteor')
          api.events.emit('sky:meteor', {})
        }
        meteors.update(dt)
      },
    })
    api.events.on('interior:changed', () => meteors.clear())
    api.config.onChange(() => (glowKey = ''))

    api.findRegistry('calendar:events')?.register({
      id: 'sky:showers',
      order: 25,
      events: (from, to) => {
        const on = (day: number) => {
          const { month, day: d } = dayOf(day)
          return showerOn(showers.all(), month, d)
        }
        const out = []
        for (let day = from; day <= to; day++) {
          const shower = on(day)
          if (!shower || (day > from && on(day - 1))) continue
          let start = day
          let end = day
          while (on(start - 1)) start--
          while (on(end + 1)) end++
          out.push({ id: `sky:shower:${start}`, name: t('sky.shower.name'), note: t('sky.shower.note'), icon: 'star', color: '#1f7f98', from: start, to: end })
        }
        return out
      },
    })
    api.findRegistry('daily:sections')?.register({
      id: 'sky:tonight',
      order: 11,
      line: () => (rateOf(api.time.dayIndex, new Date(api.time.now().ms)) > 0 ? { icon: 'star', text: t('sky.shower'), today: true } : null),
    })
    api.commands.register({
      name: 'sky',
      description: 'Небо: sky (что ночью) · sky stars (звездопад сейчас) · sky glow (море светится) · sky auto',
      usage: '[stars | glow | auto]',
      run: ([a]) => {
        if (a) forced = a === 'stars'
        if (a) glowing = a === 'glow'
        check = 0
        if (glowing) return 'море светится'
        return forced ? 'звездопад включён' : `сегодня ночью звёзд в минуту: ${rateOf(api.time.dayIndex, new Date(api.time.now().ms))}`
      },
    })
  },
})

interface Meteor {
  sprite: InstanceType<Three['Sprite']>
  /** Seconds left; where it starts and goes (shares of half the view, right and up). */
  left: number
  x: number
  y: number
  dx: number
  dy: number
}

/** Shooting stars: streaks of light across the top of the picture, a few sprites used over and over. */
class Meteors {
  /** 0…1: the light the last one sheds on the island. */
  flash = 0
  private readonly all: Meteor[] = []
  private readonly right: InstanceType<Three['Vector3']>
  private readonly up: InstanceType<Three['Vector3']>
  private next = 0

  constructor(
    private api: PluginApi,
    private cfg: Config,
  ) {
    const T = api.render.three
    this.right = new T.Vector3()
    this.up = new T.Vector3()
    const c = document.createElement('canvas')
    c.width = 128
    c.height = 16
    const g = c.getContext('2d')!
    // a thin tail widening to a bright head on the right
    const tail = g.createLinearGradient(0, 0, 124, 0)
    tail.addColorStop(0, 'rgba(190,215,255,0)')
    tail.addColorStop(0.8, 'rgba(225,235,255,0.6)')
    tail.addColorStop(1, 'rgba(255,255,255,1)')
    g.fillStyle = tail
    g.beginPath()
    g.moveTo(0, 8)
    g.lineTo(119, 4)
    g.arc(119, 8, 4, -Math.PI / 2, Math.PI / 2)
    g.closePath()
    g.fill()
    const tex = new T.CanvasTexture(c)
    for (let i = 0; i < 4; i++) {
      const mat = new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, blending: T.AdditiveBlending, opacity: 0 })
      const sprite = api.render.add(new T.Sprite(mat))
      sprite.renderOrder = 30
      sprite.visible = false
      this.all.push({ sprite, left: 0, x: 0, y: 0, dx: 0, dy: 0 })
      api.onDispose(() => mat.dispose())
    }
    api.onDispose(() => tex.dispose())
  }

  fall(): void {
    const m = this.all[this.next]!
    this.next = (this.next + 1) % this.all.length
    const way = Math.random() < 0.5 ? 1 : -1
    m.left = this.cfg.seconds
    m.x = -way * (0.1 + Math.random() * 0.8)
    m.y = 0.75 + Math.random() * 0.25
    m.dx = way * (0.5 + Math.random() * 0.3)
    m.dy = -(0.2 + Math.random() * 0.2)
    this.flash = 1
  }

  clear(): void {
    this.flash = 0
    for (const m of this.all) {
      m.left = 0
      m.sprite.visible = false
    }
  }

  update(dt: number): void {
    this.flash = Math.max(0, this.flash - dt / this.cfg.seconds)
    const cam = this.api.render.camera
    let ready = false
    for (const m of this.all) {
      if (m.left <= 0) continue
      m.left -= dt
      m.sprite.visible = m.left > 0
      if (!m.sprite.visible) continue
      if (!ready) {
        ready = true
        this.right.set(1, 0, 0).applyQuaternion(cam.camera.quaternion)
        this.up.set(0, 1, 0).applyQuaternion(cam.camera.quaternion)
      }
      const k = 1 - m.left / this.cfg.seconds
      const w = cam.halfWidth
      const h = cam.halfHeight
      const mat = m.sprite.material
      mat.rotation = Math.atan2(m.dy * h, m.dx * w)
      mat.opacity = Math.sin(k * Math.PI)
      mat.color.setScalar(this.cfg.bright)
      m.sprite.position
        .copy(cam.target)
        .addScaledVector(this.right, (m.x + m.dx * k) * w)
        .addScaledVector(this.up, (m.y + m.dy * k) * h)
      m.sprite.scale.set(this.cfg.length * w * 2, this.cfg.width * h * 2, 1)
    }
  }
}
