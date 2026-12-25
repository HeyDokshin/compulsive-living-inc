/** The villagers' balance (panel F2; `config/villagers.json5` overrides). */
import { z } from '@sdk'
import { LETTER_SKIP } from './letterGifts'

export const Config = z.object({
  /** A house's windows and door lamp, as a share of the evening's light: while its villager is out, while they sleep (lit in full while they are in and awake). */
  windows: z
    .object({
      away: z.number().min(0).max(1).default(0.04).meta({ step: 0.02 }),
      asleep: z.number().min(0).max(1).default(0.3).meta({ step: 0.02 }),
    })
    .prefault({}),
  /** The buildings neighbours live in (model ids); each neighbour gets one of them, the same one every time. The timber house is kept for the player. */
  houses: z.array(z.string()).min(1).default(['villagers:house_wharf']),
  /** What a newcomer lives in until a house is built: a tent (a model id). */
  tent: z.string().default('villagers:tent'),
  startResidents: z.number().int().min(0).max(8).default(3).meta({ label: 'start residents', step: 1 }),
  /** A home's distance from other buildings (cells of free ground) and from other homes (middle to middle). */
  homeClearance: z.number().int().min(0).max(10).default(3).meta({ label: 'home clearance', step: 1 }),
  /** A home's plot: so many cells square (its house about as wide). */
  homeSize: z.number().int().min(2).max(6).default(4).meta({ label: 'home size', step: 1 }),
  /** Walls of a neighbour's room (blocks): about two player heights. */
  homeWalls: z.number().int().min(2).max(8).default(3).meta({ label: 'home wall height', step: 1 }),
  homeSpacing: z.number().min(0).max(30).default(8).meta({ label: 'home spacing', step: 0.5 }),
  /** As many may live here besides the player. An island that holds more from before keeps them all. */
  maxResidents: z.number().int().min(0).max(16).default(10).meta({ label: 'max residents', step: 1 }),
  /** Tourists: one comes every so many days from so many stars of the island's rating (the highest step reached counts), and stays so many days. */
  tourists: z
    .object({
      tiers: z.array(z.object({ stars: z.number().int().min(0).max(10), every: z.number().int().min(1).max(30) })).default([
        { stars: 1, every: 4 },
        { stars: 3, every: 3 },
        { stars: 5, every: 2 },
        { stars: 8, every: 1 },
      ]),
      stay: z.number().int().min(1).max(14).default(1).meta({ label: 'stay (days)', step: 1 }),
      /** How many are known to come next. */
      queue: z.number().int().min(1).max(10).default(3).meta({ step: 1 }),
      /** Stars the island needs for a tourist to agree to stay. */
      inviteFrom: z.number().int().min(0).max(10).default(1).meta({ label: 'invite from (stars)', step: 1 }),
      /** Where they stand: this far south of the island middle (cells), or as near as there is room, at most `range` away. */
      offset: z.number().int().min(-30).max(30).default(5).meta({ step: 1 }),
      range: z.number().int().min(1).max(60).default(24).meta({ step: 1 }),
    })
    .prefault({}),
  /** May those who come first (they have a story to tell) move in though the island is full? Not since the island holds ten: they wait for a place. */
  firstOverLimit: z.boolean().default(false).meta({ label: 'first over the limit' }),
  /** With `firstOverLimit`: how many may live here at most, those over the limit counted. */
  mostResidents: z.number().int().min(0).max(32).default(24).meta({ label: 'most residents (over the limit)', step: 1 }),
  /** A newcomer every this many days while there is room. */
  arrivalEvery: z.number().int().min(1).max(30).default(2).meta({ label: 'arrival every (days)', step: 1 }),
  /** After someone leaves, nobody new moves in by themselves for this many days: time to ask a tourist to stay. */
  vacancyDays: z.number().int().min(0).max(30).default(4).meta({ label: 'free place kept (days)', step: 1 }),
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
  /** Points for asking one who thought of moving to stay (none when it was the island office that asked them to go). */
  stayPoints: z.number().int().min(0).max(30).default(10).meta({ label: 'stay points', step: 1 }),
  /** …how quickly they get going and stop (blocks/s²), how fast they turn (rad/s: walking, standing), how wide they take a corner and slow down to arrive (blocks). */
  gather: z.number().min(0.5).max(60).default(6).meta({ label: 'gets going', step: 0.5 }),
  turnRate: z.number().min(1).max(30).default(6.5).meta({ label: 'turns walking (rad/s)', step: 0.5 }),
  lookRate: z.number().min(1).max(30).default(5).meta({ label: 'turns standing (rad/s)', step: 0.5 }),
  corner: z.number().min(0.05).max(0.45).default(0.32).meta({ step: 0.01 }),
  arrive: z.number().min(0.1).max(3).default(0.7).meta({ step: 0.05 }),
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
  /** They walk no nearer than this (blocks) to a player who is busy: talking with someone, in a scene, in a window. */
  giveRoom: z.number().min(0).max(10).default(3).meta({ label: 'gives room (blocks)', step: 0.5 }),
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
