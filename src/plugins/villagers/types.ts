/** What the villagers plugin keeps and shows to others: the content's shapes, a resident, the hooks and events. */
import type { Cell, Entity, RegistryEntry, WearSlot } from '@sdk'
import type { Habits } from '@shared/idle'
import type { TouristState } from './tourism'
import type { DayLook } from './day'
import type { Answer, Fit, LineDef } from './talk'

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
  /** Outfits they put on now and then (`villagers:outfits`). */
  wardrobe: string[]
  /** What they do more or less than others with nothing to do. */
  habits?: Habits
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
  /** The scarf put on over their model (a model id), and its colours (`k`, `c`). */
  wrap?: string
  colors: Record<string, string>
  /** What they carry in it, for those who have a model of their own for this outfit (`skins`). */
  prop?: string
}

export interface VillagerDef extends RegistryEntry {
  name: string
  she: boolean
  animal: string
  /** How tall they are beside their model's own height (1). */
  scale?: number
  /** The character model they are drawn by. */
  skin: string
  /** The dye channel of the scarf their model has on: on a day with a scarf it is dyed, and nothing is put over it. */
  scarf?: string
  /** Things of their own over the model, on in any outfit: a model by slot; each is coloured by its slot's letter in `colors`. */
  wear?: Partial<Record<WearSlot, string>>
  /** Their face over the model's own (`lashes`: so many to an eye). */
  face?: Record<string, string | number | boolean>
  /** Models of theirs for other outfits (outfit id → model id); wraps go over their own. */
  skins?: Record<string, string>
  /** Where they come from and what they're like, in a few sentences (shown in their story). */
  bio?: string
  /** What they carry in their hand. */
  prop?: string
  personality: string
  phrase: string
  /** Dyes of their model by channel, and of what they `wear` by the slot's letter (none: as in the files). */
  colors: Record<string, string>
  /** Their colour on a photograph, for those who have no dye `s`. */
  fur?: string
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
  /** They live in a tent still (the island office has a house built in its place); absent on islands from before tents. */
  tent?: boolean
  /** Day they last came up to say hello. */
  hailDay?: number
  /** Their room is furnished (set up on the first visit). */
  furnished?: boolean
  /** Friendship level they last wrote about (hearts). */
  level?: number
  /** The outfit they were told to wear (`villagers:outfits`); one the game no longer has is nothing to them. */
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
export type Memory = Pick<Resident, 'points' | 'met' | 'photo' | 'level' | 'answers'> & {
  /** A house was built for them before they left: they come back to a house. */
  house?: boolean
}

/** The neighbours, for other plugins. */
export interface Bond {
  /** Who lives here (null: not on the island). */
  get(id: string): { hearts: number; met: boolean; since: number } | null
  def(id: string): VillagerDef | undefined
  letterText(text: string): string
  /** Their voice: pitch (Hz) and seconds per letter. */
  voice(id: string): { voice: number; speed: number }
  ids(): string[]
  /** Those they knew who have moved away, and how close they were. */
  away(): Array<{ id: string; hearts: number }>
  /** Their portrait (data URL), living here or not, dressed as today; `px` across. */
  face(id: string, px?: number): Promise<string>
  body(id: string): Entity | undefined
  /** An answer of this kind was given: friendship changes as the config says. */
  respond(id: string, fit: Fit): void
  /** Keep them where they are, facing the player or `at` (a scene is on); false lets them go. */
  hold(id: string, on: boolean, at?: { x: number; z: number }): void
  /**
   * Put them on a cell at once, out of bed or off the road if need be; without one, before their own door. What they do
   * at this hour goes on from there: `hold` keeps them. False: they aren't here, or the player is in a room (the
   * island waits).
   */
  put(id: string, to?: Cell): boolean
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
  /** Who came to look at the island, and who comes next. */
  tourists: TouristState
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
    'villagers:activities': ActivityDef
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

/** A villager's body in the world. */
export type Npc = Entity & Required<Pick<Entity, 'villager' | 'transform'>>
/** The player's body in the world. */
export type Player = Entity & Required<Pick<Entity, 'player' | 'transform'>>
/** A villager's house in the world. */
export type Home = Entity & Required<Pick<Entity, 'villagerHome' | 'transform'>>

/** Where an activity takes a villager, and what they turn to there. */
export interface ActivityPlace {
  /** The cell to walk to (none: they stay where they are). */
  to?: Cell
  /** Stop next to the cell, not on it (a flower bed, a stall). */
  beside?: boolean
  /** What to look at on arrival. */
  face?: { x: number; z: number }
}

/** What an activity is told when a villager takes it up. The same object every time: read it, do not keep it. */
export interface ActivityContext {
  /** The villager's id (`villagers:mila`) and entity. */
  id: string
  entity: Entity
  home: Entity
  /** The cell before their door. */
  door: Cell
  /** A cell to stand on somewhere within `radius` of a point (null: none found). */
  near(x: number, z: number, radius: number): Cell | null
}

/**
 * Something a villager does at an hour of their schedule (`villagers:activities`, filled from code): a schedule
 * names it (`[9, 12, 'mymod:dance']`; the game's own go by their short names: `plaza`, `visit`, `shore`, `own`),
 * or the hook `villagers:activity` puts it in place of what the schedule says. Sleeping, being at home and
 * watering flowers are the villagers' own and not in the registry.
 */
export interface ActivityDef extends RegistryEntry {
  /** Where they go for it now; null: nowhere to do it (they stroll near home instead). */
  place(ctx: ActivityContext): ActivityPlace | null
  /** What may show over their head while at it (an emote id). */
  emote?: string
}

/** What a villager is up to right now (not saved: worked out again from the hour). */
export interface Brain {
  path: Cell[]
  /** How fast they go now (blocks a second). */
  v: number
  /** Where they turn to while they stand (radians). */
  look?: number
  wait: number
  activity: string
  /** What to do on arrival: water a flower at, face a point. */
  water?: { x: number; z: number }
  /** Watering now, the can in hand: the slot of what they held before (null: nothing). */
  pouring?: { before: number | null }
  face?: { x: number; z: number }
  asleep: boolean
  /** Before their door: it is opening, then they go in. */
  enters?: boolean
  /** Behind it: seconds till it is open and they are seen coming out. */
  leaves?: number
  /** Not drawn: they are in their house, and its door stands open now and then. */
  unseen?: boolean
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
