/**
 * Villagers: animal neighbours with characters. Who they are, how their day goes and what they say
 * are data (content/villagers/*.json5). They walk the island on the A* grid, sleep at home at night,
 * water flowers through the same interaction matrix the player uses, chat, take gifts, ask for
 * things, become friends (5 hearts → a photo), move in every few days and sometimes think about
 * moving away. Every day they wake up in a mood, maybe in other clothes, and may have a question for
 * the player (day.ts, talk.ts): three answers, one of which fits who they are.
 *
 * Other plugins (the neighbours' stories) join in through `villagers:bond` and the `villagers:*` hooks.
 */
import { letterText } from './language'
import { definePlugin, t, regrow, ringSearch, signal, voiceLine, z, type Cell, type Entity, type RegistryEntry, type Services, type Signal } from '@sdk'
import { Talk } from './talkUi'
import { nextArrival } from './arrivals'
import { houseOf, setupHomes } from './homes'
import { windowLight } from './windows'
import { letterGifts, LETTER_SKIP } from './letterGifts'
import { dayLook, type DayLook } from './day'
import { giftOf, rollsFor } from './rolls'
import {
  activityAt,
  befriend,
  checkAnswers,
  endings,
  fill,
  FITS,
  hearts,
  lettersDue,
  MAX_POINTS,
  pickLine,
  type Answer,
  type Fit,
  type LetterTopic,
  type LineDef,
} from './talk'

export type { Answer, Fit } from './talk'

export interface PersonalityDef extends RegistryEntry {
  name: string
  voice: number
  speed: number
  likes: string[]
  dislikes: string[]
  /** What they tuck into letters now and then (item tags). */
  gives: string[]
  schedule: Array<[number, number, string]>
  /** Moods they wake up in (`villagers:moods` → how often). */
  moods: Record<string, number>
  /** Outfits they put on now and then besides their own. */
  wardrobe: string[]
}

/** A mood of the day: the face they rest in and what shows over their head. It never opens or closes anything. */
export interface MoodDef extends RegistryEntry {
  name: string
  face: string
  emotes: string[]
}

/** A question a villager has for the player, with three answers (see `checkAnswers`). */
export interface QuestionDef extends RegistryEntry {
  personality?: string
  villager?: string
  text: string
  answers: Answer[]
}

/** Something a villager asks for: one thing by name, why, and what they give for it (said right away). */
export interface RequestDef extends RegistryEntry {
  personality?: string
  villager?: string
  item: string
  count: number
  /** How they say it: «три яблока». */
  label: string
  text: string
  reward: { bells?: number; item?: string; count?: number }
}

/** What they asked for: from `villagers:requests` (`id`), or a tag (islands from before those). */
export interface Asked {
  id?: string
  tag?: string
  label: string
}

/** Something one villager feels strongly about: an item id or `#tag`, and how they call it. */
export interface Fancy {
  of: string
  label: string
}

export interface OutfitDef extends RegistryEntry {
  name: string
  parts: Record<string, string>
  colors: Record<string, string>
  prop?: string
}

export interface VillagerDef extends RegistryEntry {
  name: string
  she: boolean
  animal: string
  head: string
  /** Relative body scale (1 = player size; bears/deer slightly taller, mice/hedgehogs smaller). */
  scale?: number
  /** Default modular outfit id (`villagers:outfits`). */
  outfit?: string
  /** Innate species body parts (tail, quills, paws, talons, wings, chest fur). */
  anatomy?: Record<string, string>
  /** Skinned model drawn instead of the rig while they wear their own outfit. */
  skin?: string
  /** Skinned models for other outfits (outfit id → model id); wraps layer over the original model. */
  skins?: Record<string, string>
  /** Where they come from and what they're like, in a few sentences (shown in their story). */
  bio?: string
  /** Optional override for held hand prop. */
  prop?: string
  personality: string
  phrase: string
  colors: Record<string, string>
  house: Record<string, string>
  /** The building they live in (a model id); one of the config's `houses` when not given. */
  building?: string
  /** Their very favourite gift, and the one thing they can't stand (they let it slip in a chat). */
  favourite?: Fancy
  hated?: Fancy
}

export interface Resident {
  points: number
  met: boolean
  talkDay: number
  giftDay: number
  gifts: number
  request: Asked | null
  requestDay: number
  photo: boolean
  since: number
  /** Day they move out (-1 = staying). */
  leaving: number
  /** Day they last came up to say hello. */
  hailDay?: number
  /** Their room is furnished (set up on the first visit). */
  furnished?: boolean
  /** Friendship level they last wrote about (hearts). */
  level?: number
  /** Current outfit id if changed from their default (`villagers:outfits`). */
  outfit?: string
  /** Yesterday's gift they loved / what they were helped with: tomorrow's letter. */
  thanks?: string
  helped?: string
  /** Today's mood and clothes. */
  today?: DayLook
  /** Day of their last question, and how each was answered. */
  askDay?: number
  answers?: Record<string, Fit>
}

/** What stays of a friendship when someone moves away: it goes on when they come back. */
export type Memory = Pick<Resident, 'points' | 'met' | 'photo' | 'level' | 'answers'>

/** The neighbours, for other plugins. */
export interface Bond {
  /** Who lives here (null: not on the island). */
  get(id: string): { hearts: number; met: boolean; since: number } | null
  def(id: string): VillagerDef | undefined
  /** Their voice: pitch (Hz) and seconds per letter. */
  letterText(text: string): string
  voice(id: string): { voice: number; speed: number }
  ids(): string[]
  body(id: string): Entity | undefined
  /** An answer of this kind was given: friendship changes as the config says. */
  respond(id: string, fit: Fit): void
  /** Keep them where they are, facing the player (a scene is on); false lets them go. */
  hold(id: string, on: boolean): void
  /** Ask them to move in now (false: they live here already, or there is no room for a house). */
  invite(id: string): boolean
}

/** A place of their own to be at (the `own` activity): where to stand and what to look at. */
export interface OwnSpot {
  x: number
  z: number
  face: { x: number; z: number }
}

export interface VillagerState {
  residents: Record<string, Resident>
  nextArrival: number
  /** Short news for the morning note: "X moved in", "Y moved out". */
  news: string[]
  /** Friendships with those who moved away. */
  past: Record<string, Memory>
}

declare module '@sdk' {
  interface Components {
    villager?: { id: string }
    villagerHome?: { id: string }
  }
  interface Registries {
    'villagers:personalities': PersonalityDef
    'villagers:outfits': OutfitDef
    'villagers:villagers': VillagerDef
    'villagers:lines': LineDef & RegistryEntry
    'villagers:moods': MoodDef
    'villagers:questions': QuestionDef
    'villagers:requests': RequestDef
  }
  interface Services {
    'villagers:bond': Bond
  }
  interface GameHooks {
    /** What a villager does at this hour (an activity of their schedule; `own` — at `villagers:spot`). */
    'villagers:activity': { value: string; ctx: { id: string; hour: number } }
    'villagers:spot': { value: OwnSpot | null; ctx: { id: string } }
    /** Marks for their lines' `when.flag`. */
    'villagers:flags': { value: string[]; ctx: { id: string } }
    /** May they think about moving away? / Will they get up for a knock at night? */
    'villagers:mayLeave': { value: boolean; ctx: { id: string } }
    'villagers:mayWake': { value: boolean; ctx: { id: string } }
    /** Who moves in before the others (villager ids), and over the limit if `firstOverLimit`. */
    'villagers:first': { value: string[]; ctx: Record<string, never> }
    /**
     * The day's lucky roll came up: a recipe of theirs. Whoever has one to tell teaches it, says so and gives
     * its name (null: nobody had anything new yet).
     */
    'villagers:recipe': { value: string | null; ctx: { id: string } }
    /** More to say in a conversation: a label and what it does. */
    'villagers:choices': { value: Array<[string, () => void]>; ctx: { id: string; npc: Entity } }
  }
  interface GameEvents {
    'villagers:movedIn': { id: string }
    'villagers:movedOut': { id: string }
    'villagers:talked': { id: string }
    'villagers:gifted': { id: string; item: string; taste: string }
    'villagers:helped': { id: string; item: string }
    'villagers:wrote': { id: string; topic: string }
    /** The day's lucky roll: they gave a thing, or told a recipe (its name). */
    'villagers:lucky': { id: string; item?: string; recipe?: string }
  }
}

/** What shows over a neighbour's head on an ordinary day (a note twice as often). */
const IDLE_EMOTES = ['emotes:note', 'emotes:joy', 'emotes:idea', 'emotes:note']

const Config = z.object({
  /** A house's windows and door lamp, as a share of the evening's light: while its villager is out, while they sleep (lit in full while they are in and awake). */
  windows: z
    .object({
      away: z.number().min(0).max(1).default(0.04).meta({ step: 0.02 }),
      asleep: z.number().min(0).max(1).default(0.3).meta({ step: 0.02 }),
    })
    .prefault({}),
  /** The buildings neighbours live in (model ids); each neighbour gets one of them, the same one every time. */
  houses: z.array(z.string()).min(1).default(['villagers:house_wharf', 'villagers:house_timber']),
  startResidents: z.number().int().min(0).max(8).default(3).meta({ label: 'start residents', step: 1 }),
  /** A home's distance from other buildings (cells of free ground) and from other homes (middle to middle). */
  homeClearance: z.number().int().min(0).max(10).default(3).meta({ label: 'home clearance', step: 1 }),
  /** A home's plot: so many cells square (its house about as wide). */
  homeSize: z.number().int().min(2).max(6).default(4).meta({ label: 'home size', step: 1 }),
  homeSpacing: z.number().min(0).max(30).default(8).meta({ label: 'home spacing', step: 0.5 }),
  maxResidents: z.number().int().min(0).max(16).default(8).meta({ label: 'max residents', step: 1 }),
  /** Those who come first (they have a story to tell) may move in though the island is full; while there is room they take turns with the others. */
  firstOverLimit: z.boolean().default(true).meta({ label: 'first over the limit' }),
  /** How many may live here at most, those over the limit counted (every neighbour with a story fits by default). */
  mostResidents: z.number().int().min(0).max(32).default(24).meta({ label: 'most residents (over the limit)', step: 1 }),
  /** A newcomer every this many days while there is room. */
  arrivalEvery: z.number().int().min(1).max(30).default(2).meta({ label: 'arrival every (days)', step: 1 }),
  /** Daily chance that a villager with few hearts thinks about moving. */
  leaveChance: z.number().min(0).max(1).default(0.12).meta({ label: 'leave chance', step: 0.01 }),
  /** How often what shows over a neighbour's head is the rain, the cold or their mood of the day. */
  emoteChance: z
    .object({
      rain: z.number().min(0).max(1).default(0.6).meta({ step: 0.05 }),
      cold: z.number().min(0).max(1).default(0.3).meta({ step: 0.05 }),
      mood: z.number().min(0).max(1).default(0.6).meta({ step: 0.05 }),
    })
    .prefault({}),
  /** Who may think about moving: at most this many hearts, living here at least so many days; they go so many days after saying so. */
  leaveMaxHearts: z.number().int().min(0).max(5).default(1).meta({ label: 'leave max hearts', step: 1 }),
  leaveAfterDays: z.number().int().min(0).max(60).default(5).meta({ label: 'leave after (days)', step: 1 }),
  leaveNoticeDays: z.number().int().min(1).max(30).default(2).meta({ label: 'leave notice (days)', step: 1 }),
  walkSpeed: z.number().min(0.3).max(6).default(1.7).meta({ label: 'walk speed', step: 0.1 }),
  /** Nodes one path search may look at (paths are found one per tick). */
  pathNodes: z.number().int().min(100).max(20000).default(2500).meta({ label: 'path nodes', step: 100 }),
  talkPoints: z.number().int().min(0).max(20).default(2).meta({ label: 'talk points', step: 1 }),
  giftPoints: z
    .object({
      favourite: z.number().default(14),
      love: z.number().default(8),
      like: z.number().default(4),
      neutral: z.number().default(2),
      dislike: z.number().default(-2),
      hated: z.number().default(-6),
    })
    .prefault({}),
  /** What friendship is called at each number of hearts (0…5). */
  levels: z.array(z.string()).length(6).default(['Незнакомец', 'Знакомый', 'Приятель', 'Друг', 'Близкий друг', 'Лучший друг']),
  /** Letters: the morning chance that one friend (2+ hearts) just writes, and that a letter has something inside. */
  letterChance: z.number().min(0).max(1).default(0.2).meta({ label: 'chat letter chance', step: 0.05 }),
  letterGiftChance: z.number().min(0).max(1).default(0.5).meta({ label: 'letter gift chance', step: 0.05 }),
  /** From this many hearts a letter about friendship always comes with a present. */
  levelGiftFrom: z.number().int().min(0).max(5).default(3).meta({ label: 'level gift from', step: 1 }),
  /** Never tucked into letters (tags). */
  letterSkip: z.array(z.string()).default(LETTER_SKIP),
  /** The day's first talk with a neighbour: the chance they give a thing, and — rolled apart — that they tell a recipe. */
  talkGiftChance: z.number().min(0).max(1).default(0.1).meta({ label: 'talk gift chance', step: 0.05 }),
  talkRecipeChance: z.number().min(0).max(1).default(0.1).meta({ label: 'talk recipe chance', step: 0.05 }),
  /** A neighbour keeps from repeating this many of their last lines. */
  recentLines: z.number().int().min(0).max(30).default(6).meta({ label: 'lines not repeated', step: 1 }),
  /** Chance that a chat lets slip their favourite or the thing they can't stand. */
  hintChance: z.number().min(0).max(1).default(0.25).meta({ label: 'hint chance', step: 0.05 }),
  giftsPerDay: z.number().int().min(1).max(10).default(2).meta({ label: 'gifts per day', step: 1 }),
  /** Chance that a gift they love brings a piece of furniture back, from this many hearts on. */
  giftBackChance: z.number().min(0).max(1).default(0.35).meta({ label: 'gift back chance', step: 0.05 }),
  giftBackFrom: z.number().int().min(0).max(5).default(2).meta({ label: 'gift back from (hearts)', step: 1 }),
  /** Points for an answer that fits them, says nothing, or hurts a little. */
  answerPoints: z.object({ good: z.number().default(4), neutral: z.number().default(1), bad: z.number().default(-3) }).prefault({}),
  /** Chance that a villager has a question for the player today. */
  questionChance: z.number().min(0).max(1).default(0.6).meta({ label: 'question chance', step: 0.05 }),
  /** Chance that they wake up and put on something else. */
  changeChance: z.number().min(0).max(1).default(0.4).meta({ label: 'change chance', step: 0.05 }),
  /** Someone woken by a knock stays up this long after the talk (s). */
  upSeconds: z.number().min(5).max(600).default(45).meta({ label: 'up at night (s)', step: 5 }),
  requestChance: z.number().min(0).max(1).default(0.6).meta({ label: 'request chance', step: 0.05 }),
  requestPoints: z.number().int().min(0).max(30).default(6).meta({ label: 'request points', step: 1 }),
  /** Bells for what was asked for by tag (islands from before requests by name). */
  requestBells: z.tuple([z.number().int(), z.number().int()]).default([300, 1200]),
  /** Neighbours come up to say hello once a day: from this close (cells), not more often than every so many seconds. */
  hailRadius: z.number().min(0).max(20).default(8).meta({ label: 'hail radius', step: 0.5 }),
  hailEvery: z.number().min(1).max(600).default(35).meta({ label: 'hail every (s)', step: 1 }),
  /** Seconds between a neighbour's little emotes (average). */
  emoteEvery: z.number().min(3).max(600).default(26).meta({ label: 'emote every (s)', step: 1 }),
  /** Neighbours within this many cells answer the player's emotes. */
  emoteRadius: z.number().min(0).max(20).default(6).meta({ label: 'answer radius', step: 0.5 }),
  /** Blocks between footsteps and how loud they are (next to the player's). */
  stride: z.number().min(0.2).max(3).default(0.9).meta({ step: 0.05 }),
  stepVolume: z.number().min(0).max(1).default(0.35).meta({ label: 'step volume', step: 0.05 }),
  /** What villagers call a player without a name. */
  playerName: z.string().default('сосед'),
  /** Watering can villagers carry (they water flowers through the interaction matrix). */
  tool: z.string().default('core:watering_can'),
})
export type VillagersConfig = z.infer<typeof Config>

interface Brain {
  path: Cell[]
  wait: number
  activity: string
  /** What to do on arrival: water a flower at, face a point. */
  water?: { x: number; z: number }
  face?: { x: number; z: number }
  asleep: boolean
  /** In their house, awake: visitors welcome. */
  home?: boolean
  /** On the way to say hello to the player. */
  hail?: boolean
  /** Seconds left awake after a knock at night. */
  up?: number
  /** How lit their windows were last told to be. */
  lit?: number
  emoteIn: number
  steps: number
}

export default definePlugin({
  id: 'villagers',
  version: '0.1.0',
  description: 'Жители: характеры, распорядок, диалоги, дружба, подарки, просьбы, переезды',
  dependsOn: ['items', 'characters'],
  // homes go up after the big buildings; photos are decor pieces
  optionalDependsOn: ['decor', 'museum', 'shop', 'house', 'economy', 'garden', 'terrain', 'weather', 'daily', 'emotes', 'cutscene', 'mail', 'minimap'],

  setup(api) {
    const cfg = api.config.define(Config)
    const personalities = api.createRegistry<PersonalityDef>(
      'villagers:personalities',
      z.looseObject({
        id: z.string(),
        name: z.string(),
        voice: z.number().default(320),
        speed: z.number().default(0.028),
        likes: z.array(z.string()).default([]),
        dislikes: z.array(z.string()).default([]),
        gives: z.array(z.string()).default(['#decor:pieces']),
        schedule: z.array(z.tuple([z.number(), z.number(), z.string()])).default([]),
        moods: z.record(z.string(), z.number().min(0)).default({}),
        wardrobe: z.array(z.string()).default([]),
      }),
    )
    const outfits = api.createRegistry<OutfitDef>(
      'villagers:outfits',
      z.looseObject({
        id: z.string(),
        name: z.string(),
        parts: z.record(z.string(), z.string()).default({}),
        colors: z.record(z.string(), z.string()).default({}),
        prop: z.string().optional(),
      }),
    )
    const defs = api.createRegistry<VillagerDef>(
      'villagers:villagers',
      z.looseObject({
        id: z.string(),
        name: z.string(),
        she: z.boolean().default(false),
        animal: z.string(),
        head: z.string(),
        scale: z.number().min(0.75).max(1.25).default(1),
        outfit: z.string().optional(),
        anatomy: z.record(z.string(), z.string()).optional(),
        skin: z.string().optional(),
        skins: z.record(z.string(), z.string()).optional(),
        bio: z.string().optional(),
        prop: z.string().optional(),
        personality: z.string(),
        phrase: z.string(),
        colors: z.record(z.string(), z.string()).default({}),
        house: z.record(z.string(), z.string()).default({}),
        building: z.string().optional(),
        favourite: z.object({ of: z.string(), label: z.string() }).optional(),
        hated: z.object({ of: z.string(), label: z.string() }).optional(),
      }),
    )
    const lines = api.createRegistry<LineDef & RegistryEntry>(
      'villagers:lines',
      z.looseObject({
        id: z.string(),
        topic: z.string(),
        personality: z.string().optional(),
        villager: z.string().optional(),
        when: z
          .object({
            hours: z.tuple([z.number(), z.number()]).optional(),
            weather: z.enum(['rain', 'dry']).optional(),
            minHearts: z.number().optional(),
            maxHearts: z.number().optional(),
            seasons: z.array(z.string()).optional(),
            mood: z.string().optional(),
            flag: z.string().optional(),
          })
          .optional(),
        lines: z.array(z.string()).min(1),
      }),
    )
    const moods = api.createRegistry<MoodDef>(
      'villagers:moods',
      z.looseObject({ id: z.string(), name: z.string(), face: z.string().default('neutral'), emotes: z.array(z.string()).default([]) }),
    )
    const questions = api.createRegistry<QuestionDef>(
      'villagers:questions',
      z.looseObject({
        id: z.string(),
        personality: z.string().optional(),
        villager: z.string().optional(),
        text: z.string(),
        answers: z.array(z.object({ text: z.string(), fit: z.enum(FITS), reply: z.string() })),
      }),
    )
    questions.onChange(() => {
      for (const q of questions.all()) for (const p of checkAnswers(q.answers)) api.log.warn(`question ${q.id}: ${p}`)
    })
    const requests = api.createRegistry<RequestDef>(
      'villagers:requests',
      z.looseObject({
        id: z.string(),
        personality: z.string().optional(),
        villager: z.string().optional(),
        item: z.string(),
        count: z.number().int().min(1).default(1),
        label: z.string(),
        text: z.string(),
        reward: z.object({ bells: z.number().int().min(0).optional(), item: z.string().optional(), count: z.number().int().min(1).optional() }),
      }),
    )
    api.components.define('villager', z.object({ id: z.string() }))
    api.components.define('villagerHome', z.object({ id: z.string() }))

    const fresh = (): VillagerState => ({ residents: {}, nextArrival: -1, news: [], past: {} })
    const state: Signal<VillagerState> = signal(fresh())
    const touch = () => (state.value = { ...state.value })
    api.save.register<VillagerState>({
      version: 2,
      save: () => state.value,
      // v1 had no days of their own and no memory of those who left: both start empty
      migrate: (d) => ({ ...fresh(), ...(d as Partial<VillagerState>) }),
      load: (d) => {
        // friendships from before letters: already known, no letter about them
        for (const r of Object.values(d.residents ?? {})) r.level ??= hearts(r.points)
        state.value = { ...fresh(), ...d }
      },
    })
    const resident = (id: string) => state.value.residents[id]

    // Photos: a decor piece per villager (given at 5 hearts).
    const photoId = (v: VillagerDef) => `villagers:photo_${v.id.split(':').pop()}`
    const registerPhotos = () => {
      if (!api.services.has('decor:pieces')) return
      const pieces = api.registry('decor:pieces')
      for (const v of defs.all()) {
        if (pieces.has(photoId(v))) continue
        pieces.register({
          id: photoId(v),
          name: `Фото: ${v.name}`,
          description: `${v.name} подарил${v.she ? 'а' : ''} на память.`,
          model: 'villagers:photo',
          price: 0,
          stack: 1,
          blocker: false,
          unique: false,
          given: true,
          layer: 'top',
          surface: 0,
          indoor: false,
          variants: [{ id: 'default', name: '', palette: { s: v.colors.s ?? '#c99a70', b: v.house.q ?? '#a6d8f0' } }],
        })
      }
    }
    api.events.on('content:loaded', registerPhotos)
    registerPhotos()

    // --- homes and bodies ------------------------------------------------------------------------
    const npcs = api.entities.world.with('villager', 'transform')
    const homes = api.entities.world.with('villagerHome', 'transform')
    const npcOf = (id: string) => {
      for (const e of npcs) if (e.villager.id === id) return e
      return undefined
    }
    const homeOf = (id: string) => {
      for (const e of homes) if (e.villagerHome.id === id) return e
      return undefined
    }
    try {
      api.registry('minimap:marks').register({
        id: 'villagers:homes',
        color: '#7fa86a',
        icon: '🏡',
        get label() {
          return t('Дом соседа')
        },
        order: 30,
        minor: true,
        of: 'villagerHome',
      })
    } catch {
      // no map
    }
    // the first free row in front of the home's plot
    const door = (home: Entity) => {
      const d = home.blocker?.d ?? cfg.homeSize
      return { x: Math.floor(home.transform!.x), z: Math.floor(home.transform!.z - d / 2 + 0.001) + d }
    }

    /** A flat square plot (`homeSize`) with a free row in front, away from other buildings and homes. */
    const placeHome = (v: VillagerDef): Entity | null => {
      const cx = Math.floor(api.world.sizeX / 2)
      const cz = Math.floor(api.world.sizeZ / 2)
      const n = cfg.homeSize
      const spec = { w: n, d: n, front: 1, ground: ['#core:grassland'], level: api.world.ground, apart: cfg.homeClearance }
      const first = (api.world.seed ^ Math.imul(v.id.length * 977 + v.id.charCodeAt(v.id.length - 1), 0x9e3779b1)) >>> 0
      const plot = api.placement.relax((fits) => {
        const ok = (x: number, z: number) => {
          for (const h of homes) if (Math.hypot(h.transform.x - (x + n / 2), h.transform.z - (z + n / 2)) < cfg.homeSpacing) return false
          return fits(x, z, spec) !== null
        }
        // somewhere around the middle of the island; on a crowded one, wherever there is room
        let seed = first
        const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
        for (let tries = 0; tries < 900; tries++) {
          const a = rand() * Math.PI * 2
          const d = 10 + rand() * 34
          const x = Math.floor(cx + Math.cos(a) * d)
          const z = Math.floor(cz + Math.sin(a) * d)
          if (ok(x, z)) return { x, z }
        }
        return ringSearch(cx, cz, 10, Math.max(cx, cz), ok)
      })
      if (!plot) return null
      api.placement.clear(plot, spec)
      return api.entities.spawn({
        name: `Дом: ${v.name}`,
        transform: { x: plot.x + n / 2, y: api.world.ground, z: plot.z + n / 2, rotY: 0 },
        model: { shape: 'voxel', ref: houseOf(cfg.houses, v.id, v.building), size: [n, 3, n], color: '#f7ecd6', anchor: 'bottom' },
        blocker: { w: n, d: n, h: 4 },
        villagerHome: { id: v.id },
      })
    }
    const FUR_KEYS = ['s', 'S', 'd', 'n', 'i', 'w', 'y'] as const
    /** Compose a villager's modular rig parts, palette & hand prop for a given outfit id. */
    /** What they wear today: what they were told to (`villagers outfit`), or the day's choice. */
    const wornBy = (id: string) => resident(id)?.outfit ?? resident(id)?.today?.outfit
    const dressOf = (v: VillagerDef, outfitId?: string) => {
      const chosenId = outfitId ?? v.outfit
      const out = chosenId ? outfits.get(chosenId) : undefined
      if (v.skin && out?.parts.wrap) {
        return { parts: out.parts, palette: out.colors, prop: v.prop, skin: v.skin }
      }
      const swapped = !!outfitId && outfitId !== v.outfit
      // Start with neutral rig slots, apply species anatomy (tail, paws, talons, fur chest), then layer modular clothing items!
      const parts: Record<string, string> = {
        hat: 'none',
        glasses: 'none',
        facial: 'none',
        top: 'wardrobe:top_knit',
        outer: 'none',
        neck: 'none',
        bag: 'none',
        tail: 'none',
        ...v.anatomy,
        head: v.head,
        ...out?.parts,
      }
      // Preserve species fur colors on any outfit; use custom clothing colors on their signature outfit or outfit defaults when swapped.
      const palette: Record<string, string> = swapped ? { ...v.colors, ...out?.colors } : { ...out?.colors, ...v.colors }
      if (swapped) {
        for (const k of FUR_KEYS) if (v.colors[k]) palette[k] = v.colors[k]!
      }
      const prop = swapped ? out?.prop : (v.prop ?? out?.prop)
      // the skinned body has its own clothes modelled on: another outfit has a model of its own, or is worn by the rig
      return { parts, palette, prop, skin: swapped ? v.skins?.[outfitId] : v.skin }
    }

    const applyOutfit = (npc: Entity, v: VillagerDef, outfitId?: string) => {
      const { parts, palette, prop, skin } = dressOf(v, outfitId)
      if (npc.model) npc.model = { ...npc.model, parts, palette, skin }
      if (npc.inventory) {
        npc.inventory.slots = [{ id: cfg.tool, count: 1 }, ...(prop ? [{ id: prop, count: 1 }] : [])]
        npc.inventory.equipped = prop ? 1 : null
      }
      api.render.refreshView(npc)
    }

    /** The day's mood and clothes: worked out once a day and kept (a reload changes nothing). */
    const wakeUp = (id: string) => {
      const v = defs.get(id)
      const r = resident(id)
      const day = api.time.dayIndex
      if (!v || !r || r.today?.day === day) return
      const p = personalities.get(v.personality)
      const was = wornBy(id)
      const wardrobe = (p?.wardrobe ?? []).filter((o) => {
        const outfit = outfits.get(o)
        if (!outfit) return false
        if (outfit.parts.wrap) return !!v.skin && api.registry('models').get(v.skin)?.skinned?.attachment?.slot === 'wrap'
        return !v.skin || !!v.skins?.[o]
      })
      r.today = dayLook(v, { moods: p?.moods ?? {}, wardrobe, changeChance: cfg.changeChance, seed: api.world.seed, day })
      const npc = npcOf(id)
      if (npc && wornBy(id) !== was) applyOutfit(npc, v, wornBy(id))
    }
    const moodDefOf = (id: string) => moods.get(resident(id)?.today?.mood ?? '')
    /** Their face rests in the day's mood. */
    const wearMood = (npc: Entity) => {
      const face = moodDefOf(npc.villager!.id)?.face
      if (face && api.services.has('faces:control')) api.services.get('faces:control').mood(npc, face as Parameters<Services['faces:control']['mood']>[1])
    }

    const spawnBody = (v: VillagerDef, home: Entity) => {
      // on the doorstep, or as near to it as there is room to stand
      const step = door(home)
      const d = api.placement.find(step, { anywhere: true }) ?? { ...step, y: api.world.surfaceY(step.x, step.z) }
      const s = v.scale ?? 1
      const { parts, palette, prop, skin } = dressOf(v, wornBy(v.id))
      return api.entities.spawn({
        name: v.name,
        transform: { x: d.x + 0.5, y: d.y, z: d.z + 0.5, rotY: 0 },
        model: { shape: 'rig', ref: 'core:chibi', scale: s / 12, palette, parts, skin, size: [1, 1, 1], color: '#fff', anchor: 'bottom' },
        biped: { speed: 0 },
        blobShadow: { radius: 0.38 * s, opacity: 0.34 },
        villager: { id: v.id },
        inventory: { slots: [{ id: cfg.tool, count: 1 }, ...(prop ? [{ id: prop, count: 1 }] : [])], equipped: prop ? 1 : null },
      })
    }
    // their homes inside: a visit while they are in
    const visits = setupHomes(api, {
      defs,
      body: npcOf,
      sendBack: (id) => {
        const npc = npcOf(id)
        const home = homeOf(id)
        if (npc?.transform && home?.transform) Object.assign(npc.transform, { x: home.transform.x, y: home.transform.y, z: home.transform.z })
      },
      furnished: (id) => !!resident(id)?.furnished,
      setFurnished: (id) => {
        const r = resident(id)
        if (r) r.furnished = true
        touch()
      },
    })
    const moveIn = (v: VillagerDef, quiet = false) => {
      const home = placeHome(v)
      if (!home) return false
      spawnBody(v, home)
      const day = api.time.dayIndex
      state.value.residents[v.id] = {
        points: 0,
        met: false,
        talkDay: -1,
        giftDay: -1,
        gifts: 0,
        request: null,
        requestDay: -1,
        photo: false,
        since: day,
        leaving: -1,
        // back again: the friendship goes on from where it was
        ...state.value.past[v.id],
      }
      delete state.value.past[v.id]
      wakeUp(v.id)
      if (!quiet) {
        state.value.news = [...state.value.news, `К нам переехал${v.she ? 'а' : ''} ${v.name} (${v.animal})! Загляните познакомиться.`]
        api.ui.notify(t('На остров переехал{a} {name}!', { ...endings(v.she), name: t(v.name) }), { icon: '🏡' })
      }
      touch()
      api.events.emit('villagers:movedIn', { id: v.id })
      return true
    }
    // --- letters ------------------------------------------------------------------------------------
    const situation = (v: VillagerDef, r: Resident) => ({
      personality: v.personality,
      hour: api.time.hour,
      raining: false,
      hearts: hearts(r.points),
      season: api.time.season,
      villager: v.id,
      mood: r.today?.mood,
      flags: api.hooks.run('villagers:flags', [], { id: v.id }),
    })
    /** Something from what they like to give (their character's `gives`), or nothing. */
    const somethingFrom = (v: VillagerDef): string | undefined => {
      const items = api.registry('items')
      const tags = personalities.get(v.personality)?.gives ?? []
      const pool = letterGifts(items, tags, cfg.letterSkip)
      return pool[Math.floor(Math.random() * pool.length)]?.id
    }
    /** A letter from a neighbour: a line for the topic, signed, maybe with a present inside. */
    const write = (v: VillagerDef, r: Resident, topic: LetterTopic | 'letter_farewell', gift: boolean, extra: Record<string, string | number> = {}) => {
      if (!api.services.has('mail:box')) return
      const line = pickLine(lines.all(), topic, situation(v, r), Math.random)
      if (!line) return
      const items = api.registry('items')
      const text = fill(line, {
        name: v.name,
        phrase: v.phrase,
        animal: v.animal,
        player: api.session.player || cfg.playerName,
        ...endings(v.she),
        hearts: hearts(r.points),
        level: cfg.levels[hearts(r.points)]!.toLowerCase(),
        ...extra,
      })
        // faces don't show on paper
        .replace(/\[\w+\]\s*/g, '')
      const present = gift ? somethingFrom(v) : undefined
      // a postscript about what's in the envelope
      const ps = present
        ? fill(pickLine(lines.all(), 'letter_ps', { ...situation(v, r), hour: 12 }, Math.random) ?? '{item} — тебе.', {
            item: items.get(present)?.name ?? present,
            phrase: v.phrase,
          })
        : ''
      api.services.get('mail:box').send({
        from: v.name,
        fromId: v.id,
        text: ps ? `${text}\n\nP. S. ${ps}` : text,
        ...(present ? { gift: { item: present, count: 1 } } : {}),
      })
      api.events.emit('villagers:wrote', { id: v.id, topic })
    }
    /** Morning post: thanks, news of a friendship, sometimes one friend just writes. */
    const morningPost = () => {
      const items = api.registry('items')
      const chatter =
        Math.random() < cfg.letterChance ? Object.keys(state.value.residents)[Math.floor(Math.random() * Object.keys(state.value.residents).length)] : undefined
      for (const [id, r] of Object.entries(state.value.residents)) {
        const v = defs.get(id)
        if (!v || r.leaving >= 0) continue
        for (const topic of lettersDue(r, id === chatter)) {
          const item = topic === 'letter_thanks' ? r.thanks : topic === 'letter_help' ? r.helped : undefined
          const gift = topic === 'letter_level' ? hearts(r.points) >= cfg.levelGiftFrom : Math.random() < cfg.letterGiftChance
          write(v, r, topic, gift, item ? { item: items.get(item)?.name ?? item } : {})
        }
        r.level = Math.max(r.level ?? 0, hearts(r.points))
        delete r.thanks
        delete r.helped
      }
    }

    const moveOut = (id: string) => {
      const v = defs.get(id)
      // a goodbye in the post for those who knew them
      const gone = resident(id)
      if (v && gone?.met && hearts(gone.points) >= 1) write(v, gone, 'letter_farewell', hearts(gone.points) >= cfg.levelGiftFrom)
      const npc = npcOf(id)
      const home = homeOf(id)
      if (npc) api.entities.despawn(npc)
      if (home) api.render.setLit(home, null)
      if (home) api.entities.despawn(home)
      visits.clear(id)
      if (gone) state.value.past[id] = { points: gone.points, met: gone.met, photo: gone.photo, level: gone.level, answers: gone.answers }
      delete state.value.residents[id]
      if (v) state.value.news = [...state.value.news, `${v.name} переехал${v.she ? 'а' : ''} на другой остров. Будем скучать!`]
      touch()
      api.events.emit('villagers:movedOut', { id })
    }
    /** Those with a skinned model before the rest (a stable sort: otherwise the order stays). */
    const skinnedFirst = (list: VillagerDef[]) => list.sort((a, b) => Number(!!b.skin) - Number(!!a.skin))
    const newcomers = () => defs.all().filter((v) => !resident(v.id))
    /** Those who move in before the others and aren't here yet. */
    const firstOnes = () => {
      const ids = api.hooks.run('villagers:first', [], NO_CTX)
      return newcomers().filter((v) => ids.includes(v.id))
    }

    api.events.on('session:started', () => {
      // a new island (or a save from before villagers): the first neighbours
      if (!Object.keys(state.value.residents).length && !api.save.hasData) {
        // the same neighbours for the same island: a seeded shuffle
        let seed = (api.world.seed ^ 0x5eed) >>> 0
        const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
        const pool = [...defs.all()].sort((a, b) => (a.id < b.id ? -1 : 1))
        for (let i = pool.length - 1; i > 0; i--) {
          const j = Math.floor(rand() * (i + 1))
          ;[pool[i], pool[j]] = [pool[j]!, pool[i]!]
        }
        const first = api.hooks.run('villagers:first', [], NO_CTX)
        const ranked = skinnedFirst(pool.sort((a, b) => Number(first.includes(b.id)) - Number(first.includes(a.id))))
        const starters = ranked.slice(0, cfg.startResidents)
        // Keep a place for a neighbour without a story when all story residents can still arrive.
        if (cfg.firstOverLimit && starters.length > 1 && starters.every((v) => first.includes(v.id))) {
          const guest = ranked.find((v) => !first.includes(v.id))
          if (guest) starters[starters.length - 1] = guest
        }
        for (const v of starters) moveIn(v, true)
      }
      // Older saves may contain residents but no scheduled arrival. Preserve a valid date.
      if (state.value.nextArrival < 0) {
        state.value.nextArrival = api.time.dayIndex + cfg.arrivalEvery
        touch()
      }
      // homes from a save made when they were smaller: as big as now, the door in its row
      for (const home of [...homes]) {
        const was = home.blocker?.w
        if (!was || was === cfg.homeSize) continue
        Object.assign(home.transform, regrow(home.transform, was, cfg.homeSize))
        api.entities.world.removeComponent(home, 'blocker')
        api.entities.world.addComponent(home, 'blocker', { w: cfg.homeSize, d: cfg.homeSize, h: 4 })
        api.render.setModel(home, { ...home.model!, size: [cfg.homeSize, 3, cfg.homeSize] })
      }
      // bodies or homes lost (content changed): put them back
      for (const id of Object.keys(state.value.residents)) {
        const v = defs.get(id)
        if (!v) continue
        wakeUp(id)
        const home = homeOf(id) ?? placeHome(v)
        const npc = npcOf(id)
        if (home && !npc) spawnBody(v, home)
        // a body from a save made before they had a skinned model (or after it is gone)
        else if (npc?.model) {
          const { skin } = dressOf(v, wornBy(id))
          if (npc.model.skin !== skin) {
            npc.model = { ...npc.model, skin }
            api.render.refreshView(npc)
          }
        }
      }
      brains.clear()
    })

    // Days go by: newcomers, leavers.
    api.events.on('time:day', ({ dayIndex, catchUp }) => {
      const st = state.value
      for (const [id, r] of Object.entries(st.residents)) {
        if (r.leaving >= 0 && dayIndex >= r.leaving) moveOut(id)
        if (!catchUp) wakeUp(id)
      }
      // the post, arrivals and departures happen once per date: going back to a day changes no one's plans
      if (!api.time.claim(`villagers:morning:${dayIndex}`)) return touch()
      morningPost()
      const living = Object.entries(st.residents)
      if (st.nextArrival >= 0 && dayIndex >= st.nextArrival) {
        const first = firstOnes()
        const firstIds = api.hooks.run('villagers:first', [], NO_CTX)
        const others = newcomers().filter((v) => !firstIds.includes(v.id))
        const firstHere = living.filter(([id]) => firstIds.includes(id)).length
        const turn = nextArrival({
          firstHere,
          othersHere: living.length - firstHere,
          firstWaiting: first.length,
          othersWaiting: others.length,
          room: living.length < cfg.maxResidents,
          firstOverLimit: cfg.firstOverLimit && living.length < cfg.mostResidents,
        })
        const all = turn === 'first' ? first : turn === 'other' ? others : []
        const skinned = all.filter((v) => v.skin)
        const from = skinned.length ? skinned : all
        const v = from[Math.floor(Math.random() * from.length)]
        if (v) moveIn(v)
        st.nextArrival = dayIndex + cfg.arrivalEvery
      }
      // someone who never really made friends may think about moving (one at a time)
      if (!living.some(([, r]) => r.leaving >= 0) && living.length > cfg.startResidents && Math.random() < cfg.leaveChance) {
        const lonely = living.filter(
          ([id, r]) => hearts(r.points) <= cfg.leaveMaxHearts && dayIndex - r.since >= cfg.leaveAfterDays && api.hooks.run('villagers:mayLeave', true, { id }),
        )
        const pick = lonely[Math.floor(Math.random() * lonely.length)]
        if (pick) pick[1].leaving = dayIndex + cfg.leaveNoticeDays
      }
      touch()
    })

    // --- walking and the daily routine ------------------------------------------------------------
    const brains = new Map<Entity, Brain>()
    const blocks = api.registry('blocks')
    /** Not out at the rim of the world, nor into a room. */
    const off = (x: number, zz: number) => x < 1 || zz < 1 || x >= api.world.sizeX - 1 || zz >= api.world.sizeZ - 1 || !!api.interiors.roomAt(x + 0.5, zz + 0.5)
    const standY = (x: number, zz: number): number | null => (off(x, zz) ? null : api.walk.stand(x, zz))
    let searchesThisTick = 0
    const pathTo = (from: Entity, goal: Cell, near = false): Cell[] | null => {
      if (searchesThisTick++ > 0) return null // one search per tick across all villagers
      const start = { x: Math.floor(from.transform!.x), z: Math.floor(from.transform!.z) }
      const adjacent = (x: number, zz: number) => Math.abs(x - goal.x) <= 1 && Math.abs(zz - goal.z) <= 1 && (x !== goal.x || zz !== goal.z)
      return api.walk.path(start, { to: goal, goal: near ? adjacent : undefined, avoid: off, maxNodes: cfg.pathNodes })
    }
    const randomNear = (cx: number, cz: number, r: number): Cell | null => {
      for (let i = 0; i < 12; i++) {
        const x = Math.floor(cx + (Math.random() * 2 - 1) * r)
        const zz = Math.floor(cz + (Math.random() * 2 - 1) * r)
        if (standY(x, zz) !== null) return { x, z: zz }
      }
      return null
    }
    const landmarks = () => [...api.entities.world.with('blocker', 'transform')].filter((e) => (e.blocker.w ?? 1) > 1 && !e.villagerHome)
    const planNext = (npc: Entity, b: Brain, home: Entity) => {
      const t = npc.transform!
      b.water = undefined
      b.face = undefined
      const d = door(home)
      switch (b.activity) {
        case 'home':
        case 'sleep': {
          if (Math.floor(t.x) === d.x && Math.floor(t.z) === d.z) {
            // inside the house: hidden by its walls (asleep, or in and glad of a visit)
            if (b.activity === 'sleep') b.asleep = true
            else b.home = true
            t.x = home.transform!.x
            t.z = home.transform!.z
            return
          }
          b.path = pathTo(npc, d) ?? []
          return
        }
        case 'up':
          return // woken by a knock: at the door
        case 'own': {
          const spot = api.hooks.run('villagers:spot', null, { id: npc.villager!.id })
          if (!spot) break
          if (Math.floor(t.x) !== Math.floor(spot.x) || Math.floor(t.z) !== Math.floor(spot.z))
            b.path = pathTo(npc, { x: Math.floor(spot.x), z: Math.floor(spot.z) }) ?? []
          b.face = spot.face
          return
        }
        case 'garden': {
          let best: Entity | null = null
          let bestD = 14
          for (const f of api.entities.world.with('flower', 'transform')) {
            const dd = Math.hypot(f.transform.x - t.x, f.transform.z - t.z) + (f.flower.watered === api.time.dayIndex ? 8 : 0)
            if (dd < bestD) ((best = f), (bestD = dd))
          }
          if (best) {
            const fc = { x: Math.floor(best.transform!.x), z: Math.floor(best.transform!.z) }
            const p = pathTo(npc, fc, true)
            if (p) {
              b.path = p
              b.water = fc
              return
            }
          }
          break
        }
        case 'plaza': {
          const c = randomNear(api.world.sizeX / 2, api.world.sizeZ / 2 + 6, 6)
          if (c) b.path = pathTo(npc, c) ?? []
          return
        }
        case 'visit': {
          const all = landmarks()
          const lm = all[Math.floor(Math.random() * all.length)]
          if (lm) {
            const front = { x: Math.floor(lm.transform!.x), z: Math.floor(lm.transform!.z + (lm.blocker!.d ?? 1) / 2 + 1) }
            const c = randomNear(front.x + 0.5, front.z + 0.5, 1.5) ?? front
            b.path = pathTo(npc, c) ?? []
            b.face = { x: lm.transform!.x, z: lm.transform!.z }
            return
          }
          break
        }
        case 'shore': {
          const water = api.services.has('terrain:water') ? api.services.get('terrain:water') : null
          if (!water) break
          for (let i = 0; i < 20; i++) {
            const c = randomNear(t.x, t.z, 14)
            if (!c) continue
            const wet = [
              [1, 0],
              [-1, 0],
              [0, 1],
              [0, -1],
            ].find(([dx, dz]) => water.kindAt(c.x + dx!, c.z + dz!))
            if (!wet) continue
            b.path = pathTo(npc, c) ?? []
            b.face = { x: c.x + wet[0]! + 0.5, z: c.z + wet[1]! + 0.5 }
            return
          }
          break
        }
      }
      const c = randomNear(d.x + 0.5, d.z + 2.5, 6)
      if (c) b.path = pathTo(npc, c) ?? []
    }

    let stopHail: (() => void) | undefined
    const silenceHail = () => {
      stopHail?.()
      stopHail = undefined
    }
    api.onDispose(silenceHail)
    api.events.on('session:started', silenceHail)
    let talkingTo: Entity | null = null
    /** Those in a scene: they stay where they are. */
    const held = new Set<string>()
    const activityCtx = { id: '', hour: 0 }
    let hailIn = 4
    const emotes = () => (api.services.has('emotes:show') ? api.services.get('emotes:show') : null)
    const raining = () => (api.services.has('weather:forecast') ? api.services.get('weather:forecast').current()?.precipitation === 'rain' : false)
    /** A line for a moment outside a conversation. */
    const line = (v: VillagerDef, r: Resident, topic: string) => {
      const text = pickLine(lines.all(), topic, { ...situation(v, r), raining: raining() }, Math.random)
      return fill(t(text ?? ''), {
        name: t(v.name),
        phrase: t(v.phrase),
        animal: t(v.animal),
        player: api.session.player || t(cfg.playerName),
        ...endings(v.she),
      })
    }
    const moodOf = (id: string, b: Brain): string => {
      if (raining() && Math.random() < cfg.emoteChance.rain) return 'emotes:rain'
      if (api.time.season === 'winter' && Math.random() < cfg.emoteChance.cold) return 'emotes:cold'
      if (b.activity === 'garden') return 'emotes:flower'
      const own = moodDefOf(id)?.emotes
      if (own?.length && Math.random() < cfg.emoteChance.mood) return own[Math.floor(Math.random() * own.length)]!
      return IDLE_EMOTES[Math.floor(Math.random() * IDLE_EMOTES.length)]!
    }
    // Neighbours who see the player's emote turn and answer a moment later.
    const answers: Array<{ npc: Entity; id: string; in: number }> = []
    api.events.on('emotes:shown', ({ entity, id }) => {
      const reply = entity.player && api.services.has('emotes:show') ? api.registry('emotes:emotes').get(id)?.reply : undefined
      if (!reply?.length) return
      for (const npc of npcs) {
        const b = brains.get(npc)
        if (!b || b.asleep || Math.hypot(npc.transform.x - entity.transform!.x, npc.transform.z - entity.transform!.z) > cfg.emoteRadius) continue
        npc.transform.rotY = Math.atan2(entity.transform!.x - npc.transform.x, entity.transform!.z - npc.transform.z)
        b.path = []
        b.wait = 2.5
        b.hail = false
        answers.push({ npc, id: reply[Math.floor(Math.random() * reply.length)]!, in: 0.5 + Math.random() * 0.7 })
      }
    })
    api.systems.add({
      id: 'answers',
      outdoors: true, // the island waits while you're in a room
      phase: 'update',
      run: ({ dt }) => {
        for (let i = answers.length - 1; i >= 0; i--) {
          const a = answers[i]!
          if ((a.in -= dt) > 0) continue
          answers.splice(i, 1)
          if (api.entities.world.has(a.npc)) emotes()?.show(a.npc, a.id)
        }
      },
    })
    const player = () => {
      for (const e of api.entities.world.with('player', 'transform')) return e
      return undefined
    }
    api.systems.add({
      id: 'brains',
      outdoors: true, // the island waits while you're in a room
      phase: 'update',
      run: ({ dt }) => {
        searchesThisTick = 0
        hailIn -= dt
        const pl = player()
        const hour = api.time.hour
        for (const npc of npcs) {
          const v = defs.get(npc.villager.id)
          const home = homeOf(npc.villager.id)
          if (!v || !home) continue
          const pers = personalities.get(v.personality)
          let b = brains.get(npc)
          const t = npc.transform
          if (!b) {
            // in the house (a save made at night): asleep there until the morning wakes them
            const asleep = Math.abs(t.x - home.transform.x) < 1.5 && Math.abs(t.z - home.transform.z) < 1.5
            brains.set(
              npc,
              (b = { path: [], wait: Math.random() * 2, activity: asleep ? 'sleep' : '', asleep, emoteIn: Math.random() * cfg.emoteEvery, steps: 0 }),
            )
          }
          const busy = talkingTo === npc || held.has(npc.villager.id)
          if (b.up && !busy) b.up = Math.max(0, b.up - dt)
          const lit = windowLight(b, cfg.windows)
          if (lit !== b.lit) api.render.setLit(home, (b.lit = lit))
          activityCtx.id = npc.villager.id
          activityCtx.hour = hour
          const activity = b.up ? 'up' : api.hooks.run('villagers:activity', activityAt(pers?.schedule ?? [], hour), activityCtx)
          if (activity !== b.activity) {
            b.activity = activity
            b.path = []
            b.wait = 0
            if ((b.asleep || b.home) && (activity === 'sleep' || activity === 'home')) {
              // from one indoor time to the other (home → bed, awake in the morning): they stay in
              b.asleep = activity === 'sleep'
              b.home = activity === 'home'
            } else if (b.asleep || b.home) {
              // wake up, or time to go out: step out of the door
              const d = door(home)
              t.x = d.x + 0.5
              t.z = d.z + 0.5
              t.y = api.world.surfaceY(d.x, d.z)
              b.asleep = false
              b.home = false
            }
          }
          if (b.home) {
            npc.biped!.speed = 0
            continue
          }
          if (b.asleep) {
            npc.biped!.speed = 0
            if ((b.emoteIn -= dt) <= 0) {
              b.emoteIn = cfg.emoteEvery * 0.3
              emotes()?.show(home, 'emotes:sleepy', { height: 3.4, silent: true })
            }
            continue
          }
          if ((b.emoteIn -= dt) <= 0) {
            b.emoteIn = cfg.emoteEvery * (0.5 + Math.random())
            wearMood(npc)
            if (!b.hail && !busy) emotes()?.show(npc, moodOf(npc.villager.id, b), { silent: !pl || Math.hypot(pl.transform.x - t.x, pl.transform.z - t.z) > 8 })
          }
          // a neighbour nearby who hasn't said hello today comes up
          if (pl && !b.hail && !busy && hailIn <= 0 && emotes() && !api.interiors.current) {
            const r = resident(npc.villager.id)
            const far = Math.hypot(pl.transform.x - t.x, pl.transform.z - t.z)
            if (r && r.hailDay !== api.time.dayIndex && far < cfg.hailRadius) {
              const p = far < 1.8 ? [] : pathTo(npc, { x: Math.floor(pl.transform.x), z: Math.floor(pl.transform.z) }, true)
              hailIn = p ? cfg.hailEvery : 2 // no way there: don't search again every tick
              if (p) {
                b.hail = true
                b.path = p
                b.wait = 0
                b.water = undefined
                emotes()?.show(npc, 'emotes:surprise', { silent: true, seconds: 0.9 })
              }
            }
          }
          // in a conversation: stand and look at the player
          if (busy && pl) {
            const face = Math.atan2(pl.transform.x - t.x, pl.transform.z - t.z)
            t.rotY = api.services.has('cutscene:talk') ? api.services.get('cutscene:talk').cheat(face) : face
            npc.biped!.speed = 0
            continue
          }
          const next = b.path[0]
          if (!next) {
            npc.biped!.speed = 0
            if (b.hail) {
              b.hail = false
              b.wait = 4
              const r = resident(npc.villager.id)
              if (pl && r && Math.hypot(pl.transform.x - t.x, pl.transform.z - t.z) < 4) {
                t.rotY = Math.atan2(pl.transform.x - t.x, pl.transform.z - t.z)
                r.hailDay = api.time.dayIndex
                const greeting = line(v, r, 'hail')
                emotes()?.say(npc, greeting)
                npc.biped!.action = { name: 'wave', t: 0 }
                silenceHail()
                stopHail = voiceLine(api, pers?.voice ?? 320, pers?.speed ?? 0.028, greeting)
              }
              continue
            }
            if ((b.wait -= dt) > 0) continue
            if (b.water) {
              // water the flower through the interaction matrix, temporarily equipping the watering can
              t.rotY = Math.atan2(b.water.x + 0.5 - t.x, b.water.z + 0.5 - t.z)
              const prevEq = npc.inventory?.equipped ?? null
              if (npc.inventory) npc.inventory.equipped = 0
              const ctx = api.interactions.at(npc, b.water.x, b.water.z)
              // (someone may have stepped in between: one doesn't water the neighbours)
              const def = ctx.target?.biped ? null : api.interactions.perform(ctx)
              if (npc.inventory) npc.inventory.equipped = prevEq
              if (def && npc.biped) npc.biped.action = { name: 'water', t: 0 }
              b.water = undefined
              b.wait = 2 + Math.random() * 3
              continue
            }
            if (b.face) {
              t.rotY = Math.atan2(b.face.x - t.x, b.face.z - t.z)
              b.face = undefined
              b.wait = 4 + Math.random() * 8
              continue
            }
            planNext(npc, b, home)
            if (!b.path.length && !b.asleep) b.wait = 1 + Math.random() * 3
            continue
          }
          // walk to the next cell center; wait if the player is right there
          const tx = next.x + 0.5
          const tz = next.z + 0.5
          const dx = tx - t.x
          const dz = tz - t.z
          const dist = Math.hypot(dx, dz)
          if (pl && Math.hypot(pl.transform.x - tx, pl.transform.z - tz) < 0.6) {
            npc.biped!.speed = 0
            continue
          }
          const step = cfg.walkSpeed * dt
          if (dist <= step) {
            t.x = tx
            t.z = tz
            b.path.shift()
          } else {
            t.x += (dx / dist) * step
            t.z += (dz / dist) * step
          }
          const want = Math.atan2(dx, dz)
          const turn = Math.atan2(Math.sin(want - t.rotY), Math.cos(want - t.rotY))
          t.rotY += turn * Math.min(1, dt * 10)
          const gy = api.walk.floorAt(t.x, t.z)
          t.y += (gy - t.y) * Math.min(1, dt * 12)
          npc.biped!.speed = cfg.walkSpeed / 3.1
          if ((b.steps += step) >= cfg.stride) {
            b.steps = 0
            const sound = blocks.get(api.world.getBlock(Math.floor(t.x), Math.round(t.y) - 1, Math.floor(t.z)))?.sounds?.step
            if (sound) api.audio.play(sound, { at: t, volume: cfg.stepVolume })
          }
          if (!b.path.length) b.wait = 2 + Math.random() * 6
        }
      },
    })
    api.events.on('entity:despawned', ({ entity }) => brains.delete(entity))

    // --- talking -------------------------------------------------------------------------------------
    const talking = signal<Entity | null>(null)
    const interactions = api.registry('interactions')
    /** The day's rolls, on the first talk of the date: kept by the date, so nothing is rolled or given twice. */
    const lucky = (id: string, actor: Entity | undefined) => {
      const v = defs.get(id)
      if (!v || !actor) return
      const day = api.time.dayIndex
      const seed = api.world.seed | 0
      const rolls = rollsFor(seed, day, id, { item: cfg.talkGiftChance, recipe: cfg.talkRecipeChance })
      const name = t(v.name)
      if (rolls.item && api.time.claim(`villagers:lucky:${id}:${day}`)) {
        const pool = letterGifts(api.registry('items'), personalities.get(v.personality)?.gives ?? [], cfg.letterSkip)
        const item = giftOf(pool, seed, day, id)
        if (item) {
          api.services.get('items:inventory').give(actor, item.id, 1, { quiet: true, fresh: true })
          api.ui.notify(t('{name} дарит вам: {item}', { name, item: t(item.name) }), { icon: '🎁' })
          api.events.emit('villagers:lucky', { id, item: item.id })
        }
      }
      if (rolls.recipe && api.time.claim(`villagers:told:${id}:${day}`)) {
        const recipe = api.hooks.run('villagers:recipe', null, { id })
        if (recipe) api.events.emit('villagers:lucky', { id, recipe })
      }
    }
    const talkTo = (npc: Entity) => {
      wakeUp(npc.villager!.id)
      wearMood(npc)
      silenceHail()
      talking.value = npc
      talkingTo = npc
      api.ui.open('villagers:talk')
      api.events.emit('villagers:talked', { id: npc.villager!.id })
      let actor: Entity | undefined
      for (const e of api.entities.world.with('player', 'transform')) actor = e
      lucky(npc.villager!.id, actor)
    }
    interactions.register({
      id: 'villagers:talk',
      entity: 'villager',
      priority: 70,
      anim: 'none',
      label: (ctx) => `${t('Поговорить')}: ${t(defs.get(ctx.target!.villager!.id)?.name ?? '')}`,
      when: (ctx) => !!ctx.actor.player && !brains.get(ctx.target!)?.asleep && !held.has(ctx.target!.villager!.id),
      run: (ctx) => talkTo(ctx.target!),
    })
    interactions.register({
      id: 'villagers:knock',
      entity: 'villagerHome',
      priority: 50,
      anim: 'none',
      sound: 'core:dig',
      label: () => t('Постучать'),
      run: (ctx) => {
        const id = ctx.target!.villagerHome!.id
        const v = defs.get(id)
        const npc = npcOf(id)
        const b = npc ? brains.get(npc) : undefined
        if (b?.home) {
          api.audio.play('ui:open')
          visits.enter(ctx.actor, id)
          return
        }
        // something on their mind: they come out even at night
        if (npc?.transform && b?.asleep && api.hooks.run('villagers:mayWake', false, { id })) {
          const d = door(ctx.target!)
          Object.assign(npc.transform, { x: d.x + 0.5, y: api.world.surfaceY(d.x, d.z), z: d.z + 0.5 })
          Object.assign(b, { asleep: false, up: cfg.upSeconds, activity: 'up', path: [] })
          api.audio.play('ui:open')
          talkTo(npc)
          return
        }
        api.ui.toast(
          b?.asleep
            ? t('Тишина… {name} спит. Zzz', { name: t(v?.name ?? 'Кто-то') })
            : t('{name} сейчас гуляет где-то на острове.', { name: t(v?.name ?? 'Хозяин') }),
        )
      },
    })
    api.events.on('ui:closed', ({ id }) => {
      if (id !== 'villagers:talk') return
      talking.value = null
      talkingTo = null
    })
    /** What each said lately (only until the page closes). */
    const said = new Map<string, string[]>()
    // a conversation is a close-up of the two of you
    if (api.services.has('cutscene:talk')) api.services.get('cutscene:talk').conversation('villagers:talk', () => talking.value)
    api.ui.window({
      id: 'villagers:talk',
      get title() {
        return t('Разговор')
      },
      backdrop: 'clear',
      align: 'bottom',
      component: () => (
        <Talk
          api={api}
          cfg={cfg}
          who={talking}
          state={state}
          touch={touch}
          defs={defs}
          personalities={personalities}
          situation={situation}
          raining={raining}
          lines={lines}
          said={(id) => said.get(id) ?? []}
          remember={(id, line) => void said.set(id, [...(said.get(id) ?? []).filter((l) => l !== line), line].slice(-cfg.recentLines))}
          questions={questions}
          requests={requests}
          photoId={photoId}
        />
      ),
    })

    api.services.provide('villagers:bond', {
      get: (id) => {
        const r = resident(id)
        return r ? { hearts: hearts(r.points), met: r.met, since: r.since } : null
      },
      def: (id) => defs.get(id),
      letterText,
      voice: (id) => {
        const p = personalities.get(defs.get(id)?.personality ?? '')
        return { voice: p?.voice ?? 320, speed: p?.speed ?? 0.028 }
      },
      ids: () => Object.keys(state.value.residents),
      body: npcOf,
      respond: (id, fit) => {
        const r = resident(id)
        if (!r) return
        r.points = befriend(r.points, cfg.answerPoints[fit])
        touch()
      },
      hold: (id, on) => void (on ? held.add(id) : held.delete(id)),
      invite: (id) => {
        const v = defs.get(id)
        return !!v && !resident(id) && moveIn(v)
      },
    })
    api.events.on('session:started', () => held.clear())

    // --- notes, commands ---------------------------------------------------------------------------
    try {
      api.registry('daily:sections').register({
        id: 'villagers:news',
        order: 25,
        line: () => {
          const st = state.value
          const news = st.news
          st.news = []
          if (news.length) return { icon: '🏡', text: news.map((x) => t(x)).join(' ') }
          const asks = Object.entries(st.residents)
            .filter(([, r]) => r.request)
            .map(([id]) => t(defs.get(id)?.name ?? id))
          return asks.length ? { icon: '📝', text: `${t('Ждут вашей помощи')}: ${asks.join(', ')}.` } : null
        },
      })
    } catch {
      // no daily notes
    }

    api.commands.register({
      name: 'villagers',
      description:
        'Жители: villagers · villagers add [id] · villagers day (настроение и наряд дня) · villagers outfit <id> [наряд|random] · villagers friend <id> <очки> · villagers leave <id> · villagers visit [id] · villagers post',
      usage: '[add [id] | day | outfit [id] [outfit] | friend id points | leave id | visit [id] | post]',
      run: ([what, id, n]) => {
        if (what === 'add') {
          const v = id ? defs.get(id.includes(':') ? id : `villagers:${id}`) : newcomers()[0]
          if (!v || resident(v.id)) throw new Error('нет такого или уже живёт')
          if (!moveIn(v)) throw new Error('нет места для дома')
        }
        const full = id && (id.includes(':') ? id : `villagers:${id}`)
        if (what === 'day')
          return Object.entries(state.value.residents)
            .map(
              ([rid]) => `${(defs.get(rid)?.name ?? rid).padEnd(10)} ${moodDefOf(rid)?.name ?? '—'} · ${outfits.get(wornBy(rid) ?? '')?.name ?? 'своя одежда'}`,
            )
            .join('\n')
        if (what === 'outfit') {
          if (!full)
            return outfits
              .all()
              .map((o) => `${o.id.padEnd(26)} ${o.name}`)
              .join('\n')
          const v = defs.get(full)
          const r = resident(full)
          const npc = npcOf(full)
          if (!v || !r || !npc) throw new Error('такой сосед здесь не живёт')
          const allOutfits = outfits.all().filter((o) => !o.parts.wrap || !!v.skin)
          const pick =
            !n || n === 'random'
              ? allOutfits[Math.floor(Math.random() * allOutfits.length)]
              : outfits.get(n.includes(':') ? n : n.startsWith('outfit_') ? `villagers:${n}` : `villagers:outfit_${n}`)
          if (!pick || !allOutfits.includes(pick)) throw new Error(`нет наряда "${n}"`)
          r.outfit = pick.id
          applyOutfit(npc, v, pick.id)
          touch()
          return `${v.name} теперь носит: ${pick.name} (${pick.id})`
        }
        if (what === 'friend' && full && resident(full)) {
          resident(full)!.points = Math.max(0, Math.min(MAX_POINTS, Number(n)))
          touch()
        }
        if (what === 'post') {
          // as if everyone had met you and the morning had come
          for (const r of Object.values(state.value.residents)) r.met = true
          morningPost()
          touch()
        }
        if (what === 'visit') {
          // straight into a neighbour's home, as if they had just let you in
          const vid = full || Object.keys(state.value.residents)[0]
          const npc = vid ? npcOf(vid) : undefined
          const home = vid ? homeOf(vid) : undefined
          const pl = player()
          if (!vid || !npc || !home || !pl) throw new Error('никто не живёт')
          const b = brains.get(npc)
          if (b) Object.assign(b, { home: true, asleep: false, path: [] })
          Object.assign(npc.transform, { x: home.transform.x, z: home.transform.z })
          visits.enter(pl, vid)
          return `в гостях: ${defs.get(vid)?.name}`
        }
        if (what === 'leave' && full && resident(full)) {
          resident(full)!.leaving = api.time.dayIndex + 1
          touch()
        }
        return Object.entries(state.value.residents)
          .map(([rid, r]) => {
            const v = defs.get(rid)
            const npc = npcOf(rid)
            const b = npc ? brains.get(npc) : undefined
            return `${(v?.name ?? rid).padEnd(10)} ${'♥'.repeat(hearts(r.points))}${'♡'.repeat(5 - hearts(r.points))} ${cfg.levels[hearts(r.points)]} · ${b?.asleep ? 'спит' : (b?.activity ?? '')}${r.request ? ` · просит ${r.request.label}` : ''}${r.leaving >= 0 ? ' · собирается уезжать' : ''}`
          })
          .join('\n')
      },
    })
    const lineupProps: Entity[] = []
    let lineupActive = false
    const clearLineup = () => {
      for (const e of lineupProps) if (api.entities.world.has(e)) api.entities.despawn(e)
      lineupProps.length = 0
      if (lineupActive) {
        lineupActive = false
        api.render.camera.cut(false, 0.25)
      }
    }
    api.events.on('session:started', clearLineup)
    api.events.on('interior:changed', clearLineup)
    api.onDispose(clearLineup)

    // Concept 07 showcase order: Badger/Raccoon Scholar, Fox Postman, Hedgehog Baker, [Player], Owl Bookworm, Bear/Otter Lantern, Rabbit Gardener
    const DEFAULT_LINEUP = ['villagers:bublik', 'villagers:iriska', 'villagers:kolyuchka', 'villagers:ugu', 'villagers:ponchik', 'villagers:pryg']
    api.commands.register({
      name: 'lineup',
      description: 'Линейка персонажей для сравнения с концептами: lineup [ids...] · lineup off — убрать',
      usage: '[off | id1 id2 ...]',
      run: (args) => {
        if (args[0] === 'off') {
          clearLineup()
          return 'lineup off'
        }
        clearLineup()
        const pl = player()
        if (!pl) throw new Error('нет игрока')
        const ids = args.length ? args.map((a) => (a.includes(':') ? a : `villagers:${a}`)) : DEFAULT_LINEUP
        const list = ids.map((id) => defs.get(id)).filter((v): v is VillagerDef => !!v)
        if (!list.length) throw new Error('нет таких жителей')
        const px = pl.transform.x
        const pz = pl.transform.z
        const py = api.world.surfaceY(px, pz)
        pl.transform.y = py
        pl.transform.rotY = 0
        const step = 1.24
        const half = Math.floor(list.length / 2)
        list.forEach((v, i) => {
          const slot = i < half ? i - half : i - half + 1
          const x = px + slot * step
          const y = api.world.surfaceY(x, pz)
          const s = v.scale ?? 1
          const { parts, palette, prop, skin } = dressOf(v, wornBy(v.id))
          lineupProps.push(
            api.entities.spawn({
              name: v.name,
              transform: { x, y, z: pz, rotY: 0 },
              model: {
                shape: 'rig',
                ref: 'core:chibi',
                scale: s / 12,
                palette,
                parts,
                skin,
                size: [1, 1, 1],
                color: '#fff',
                anchor: 'bottom',
              },
              biped: { speed: 0 },
              blobShadow: { radius: 0.38 * s, opacity: 0.34 },
              ...(prop ? { inventory: { slots: [{ id: prop, count: 1 }], equipped: 0 } } : {}),
            }),
          )
        })
        const cam = api.render.camera
        cam.shot.target.set(px, py + 0.72, pz)
        cam.shot.yaw = 0
        cam.shot.pitch = 13
        cam.shot.zoom = Math.max(2.6, Math.min(4.8, 26 / ((list.length + 1.4) * step)))
        cam.shot.clip = 200
        cam.cut(true, 0.05)
        lineupActive = true
        return `lineup: ${list.map((v) => v.name).join(', ')}`
      },
    })
  },
})

/** For hooks with nothing to tell (one object, not one per call). */
const NO_CTX = {}
