/**
 * Soundscape: generative background music (day/night moods), surf near water, and who is heard
 * outdoors by season, hour and weather (data: content/ambience/ambience.calls.json5).
 */
import { definePlugin, z, type LoopHandle, type PluginApi, type RegistryEntry, type RegistryView } from '@sdk'
import { callRate } from './calls'
import { midiToHz } from '@shared/tune'
import { Composer, DAY, MOODS, NIGHT, type Mood, type MusicNote } from './music'

interface CallDef extends RegistryEntry {
  kind: 'birds' | 'crickets'
  sounds: string[]
  every: [number, number]
  hours: [number, number]
  seasons: Partial<Record<string, number>>
  volume: [number, number]
  near: boolean
  dry: boolean
}

declare module '@sdk' {
  interface Registries {
    'ambience:calls': CallDef
  }
  interface Services {
    /** The island's music makes way for a piece of somebody else's: no more of it until every such `hush` is given back. */
    'ambience:music': { hush(): () => void }
  }
}

const Pair = z.tuple([z.number(), z.number()])
const CallSchema = z.looseObject({
  id: z.string(),
  tags: z.array(z.string()).optional(),
  /** Which switch of the config turns it off. */
  kind: z.enum(['birds', 'crickets']).default('birds'),
  sounds: z.array(z.string()).min(1),
  every: z.tuple([z.number().min(0.1), z.number().min(0.1)]),
  hours: Pair.default([0, 24]),
  seasons: z.record(z.string(), z.number().min(0)).default({}),
  volume: Pair.default([1, 1]),
  near: z.boolean().default(false),
  dry: z.boolean().default(false),
})

const Config = z.object({
  music: z.boolean().default(true),
  /** Seconds of silence after each long phrase block (music that doesn't nag). */
  /** Quiet between somebody's own piece and the island's music (s). */
  afterHush: z.number().min(0).max(60).default(4).meta({ label: 'pause after a piece of somebody’s (s)', step: 0.5 }),
  musicPause: z.number().min(0).max(120).default(20).meta({ label: 'pause between pieces (s)', step: 1 }),
  surf: z.number().min(0).max(1).default(0.22).meta({ label: 'surf volume', step: 0.01 }),
  birds: z.boolean().default(true),
  crickets: z.boolean().default(true),
  /** Music of its own in rooms: room id (or `prefix*`) → mood (home, museum, shop); other rooms play the day's. */
  roomMusic: z.record(z.string(), z.enum(['home', 'museum', 'shop'])).default({
    'house:*': 'home',
    'villagers:home_*': 'home',
    'museum:hall*': 'museum',
    'shop:room': 'shop',
  }),
  /** How much of the outside is heard inside rooms. */
  indoors: z.number().min(0).max(1).default(0.12).meta({ step: 0.01 }),
})
type Config = z.infer<typeof Config>

export default definePlugin({
  id: 'ambience',
  version: '0.1.0',
  description: 'Фоновая музыка, прибой, голоса природы по сезонам',
  optionalDependsOn: ['weather'],

  setup(api) {
    const cfg = api.config.define(Config)
    const music = new MusicPlayer(api, cfg)
    api.config.onChange(() => music.retune())
    api.services.provide('ambience:music', { hush: () => music.hush() })
    const nature = new Nature(api, cfg, api.createRegistry<CallDef>('ambience:calls', CallSchema))
    api.systems.add({
      id: 'soundscape',
      phase: 'frame',
      run: ({ dt }) => {
        if (!api.audio.ready) return
        music.update()
        nature.update(dt)
      },
    })
  },
})

const hour = (api: PluginApi) => api.engineConfig.light.time
const isNight = (h: number) => h >= 19.5 || h < 5.5

class MusicPlayer {
  private composer = new Composer()
  private step = 0
  private next = 0
  private restUntil = 0
  /** The room the music was chosen for (undefined: not yet), and its own mood (null: the hour's). */
  private room: string | null | undefined = undefined
  private roomMood: Mood | null = null
  private readonly hushed = new Set<object>()

  constructor(
    private api: PluginApi,
    private cfg: Config,
  ) {}

  hush(): () => void {
    const by = {}
    this.hushed.add(by)
    return () => void this.hushed.delete(by)
  }

  update(): void {
    const a = this.api.audio
    if (!this.cfg.music) return
    const now = a.time
    if (this.hushed.size) {
      // (after it a piece begins anew, and not at once)
      this.step = 0
      this.restUntil = this.next = now + this.cfg.afterHush
      return
    }
    // a new place, a new piece: start from its first bar (and don't wait out a pause)
    const room = this.api.interiors.current
    if (room !== this.room) {
      if (this.room !== undefined) {
        this.step = 0
        this.restUntil = 0
      }
      this.room = room
      this.roomMood = this.moodOf(room)
    }
    const mood = this.roomMood ?? (isNight(hour(this.api)) ? NIGHT : DAY)
    if (now < this.restUntil) return
    if (this.next < now) this.next = now + 0.1
    // Schedule a little ahead of the audio clock for steady timing.
    while (this.next < now + 0.3) {
      const eighth = 30 / mood.bpm
      for (const n of this.composer.notesAt(this.step, mood)) this.play(n, this.next - now, eighth * 2)
      this.step++
      this.next += eighth
      // After 8 phrases (~4 min) take a break, like cozy game music does.
      if (this.step % 512 === 0) {
        this.restUntil = this.next + this.cfg.musicPause
        this.next = this.restUntil
        break
      }
    }
  }

  /** The config changed: the room we are in may have another mood now (the piece goes on). */
  retune(): void {
    if (this.room !== undefined) this.roomMood = this.moodOf(this.room)
  }

  /** A room's own mood, or null (outside, or a room that plays the hour's music). */
  private moodOf(room: string | null): Mood | null {
    if (!room) return null
    const rooms = this.cfg.roomMusic
    const own = rooms[room]
    if (own) return MOODS[own]
    for (const key in rooms) if (key.endsWith('*') && room.startsWith(key.slice(0, -1))) return MOODS[rooms[key]!]
    return null
  }

  private play(n: MusicNote, at: number, beat: number): void {
    const freq = midiToHz(n.midi)
    const a = this.api.audio
    if (n.voice === 'pad') {
      a.note({ at, wave: 'triangle', freq, attack: 0.8, duration: n.length * beat, gain: 0.03, filter: { type: 'lowpass', freq: 900, q: 0.7 } })
    } else if (n.voice === 'bass') {
      a.note({ at, wave: 'sine', freq, attack: 0.02, duration: n.length * beat, gain: 0.08 })
    } else {
      // music-box bell: sine + soft octave shimmer
      a.note({ at, wave: 'sine', freq, attack: 0.005, duration: 0.9, gain: 0.06 })
      a.note({ at, wave: 'sine', freq: freq * 2, attack: 0.005, duration: 0.35, gain: 0.015 })
    }
  }
}

class Nature {
  private surf: LoopHandle | null = null
  private sample = 0
  private shore = 0
  private time = 0
  /** Seconds until each is heard again. */
  private readonly wait = new Map<string, number>()
  private steerIn = 0
  /** The calls, listed once and again only when the registry changes (`all()` makes a new array). */
  private list: CallDef[] | null = null

  constructor(
    private api: PluginApi,
    private cfg: Config,
    private calls: RegistryView<CallDef>,
  ) {
    api.onDispose(() => this.surf?.stop())
    calls.onChange(() => (this.list = null))
  }

  update(dt: number): void {
    this.time += dt
    this.updateSurf(dt)
    const h = hour(this.api)
    const season = this.api.time.season
    const weather = this.api.services.find('weather:forecast')?.current()
    const dry = !weather || weather.precipitation === 'none'
    const heard = this.api.interiors.outdoors ? 1 : this.cfg.indoors
    const list = (this.list ??= this.calls.all())
    for (let i = 0; i < list.length; i++) {
      const c = list[i]!
      const rate = this.cfg[c.kind] ? callRate(c, season, h, dry) : 0
      if (rate <= 0) continue
      // counted down faster the more often it is heard now
      const left = (this.wait.get(c.id) ?? c.every[0] * Math.random()) - dt * rate
      if (left > 0) {
        this.wait.set(c.id, left)
        continue
      }
      this.wait.set(c.id, c.every[0] + Math.random() * (c.every[1] - c.every[0]))
      const volume = (c.volume[0] + Math.random() * (c.volume[1] - c.volume[0])) * heard
      const sound = c.sounds[Math.floor(Math.random() * c.sounds.length)]!
      if (!c.near) this.api.audio.play(sound, { volume })
      else {
        const at = this.api.render.camera.target
        const a = Math.random() * Math.PI * 2
        this.api.audio.play(sound, { at: { x: at.x + Math.cos(a) * 8, z: at.z + Math.sin(a) * 8 }, volume })
      }
    }
  }

  /** Surf: louder the more water is around the camera, swelling like waves. */
  private updateSurf(dt: number): void {
    if (!this.surf) this.surf = this.api.audio.loop({ wave: 'noise', filter: { type: 'lowpass', freq: 480, q: 0.6 } })
    if (!this.surf) return
    this.sample -= dt
    if (this.sample <= 0) {
      this.sample = 1
      this.shore = this.api.interiors.outdoors ? waterAround(this.api, 12) : this.cfg.indoors
    }
    // steering a few times a second is enough for a swell of seconds
    if ((this.steerIn -= dt) > 0) return
    this.steerIn = 0.15
    const swell = 0.65 + 0.35 * Math.sin((this.time * Math.PI * 2) / 7)
    this.surf.setGain(this.cfg.surf * Math.min(1, this.shore * 1.8) * swell, 0.8)
    this.surf.setFilter(380 + 260 * swell, 0.8)
  }
}

/** Share of sampled columns around the camera whose top is liquid. */
function waterAround(api: PluginApi, radius: number): number {
  const c = api.render.camera.target
  const blocks = api.registry('blocks')
  let water = 0
  let total = 0
  for (let dz = -radius; dz <= radius; dz += 3) {
    for (let dx = -radius; dx <= radius; dx += 3) {
      if (dx * dx + dz * dz > radius * radius) continue
      const x = Math.floor(c.x + dx)
      const z = Math.floor(c.z + dz)
      total++
      for (let y = api.world.height - 1; y >= 0; y--) {
        const id = api.world.getBlock(x, y, z)
        if (id === api.world.AIR) continue
        if (blocks.isTagged(id, '#core:liquid')) water++
        break
      }
      // outside the world is sea too
      if (x < 0 || z < 0 || x >= api.world.sizeX || z >= api.world.sizeZ) water++
    }
  }
  return total ? Math.min(1, water / total) : 0
}
