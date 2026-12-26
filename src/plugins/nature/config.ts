/** The balance of living nature: trees, rocks, sticks, dig spots. */
import { z } from '@sdk'
import { DEFAULT_RULES } from './growth'
import { Planting } from './plantingConfig'
import { Shape } from './size'

/** So many per 1000 cells of the island one can stand on (about 6300 on an island of 128×128, 10 000 on one of 160×160). */
const density = (v: number, label: string) =>
  z
    .number()
    .min(0)
    .max(50)
    .default(v)
    .meta({ label: `${label} per 1000 cells`, step: 0.01 })

export const Config = z.object({
  /** On an island whose land has no zones (another mod's); one with zones is planted by them (`planting`). */
  treesPer1000: density(7.6, 'trees'),
  planting: Planting,
  /** Share of wild trees (no fruit); the rest are mostly the island's native fruit. */
  oakShare: z.number().min(0).max(1).default(0.45).meta({ label: 'wild share', step: 0.05 }),
  /** Of the fruit trees, how many bear a non-native fruit. */
  foreignShare: z.number().min(0).max(1).default(0.1).meta({ label: 'foreign fruit share', step: 0.05 }),
  /** How thick a rock is to one walking past (blocks from the middle); a trunk: `shape.trunk`. */
  girth: z
    .object({
      rock: z.number().min(0.05).max(0.49).default(0.42).meta({ step: 0.01 }),
    })
    .prefault({}),
  rocksPer1000: density(0.95, 'rocks'),
  /** A shaken tree's crown: how long it sways (s), how fast (rad/s) and how far it leans (rad). */
  wobble: z
    .object({
      seconds: z.number().min(0.1).max(5).default(1.7).meta({ step: 0.05 }),
      speed: z.number().min(1).max(80).default(15).meta({ step: 1 }),
      lean: z.number().min(0).max(0.5).default(0.13).meta({ step: 0.005 }),
      /** Share of the lean the other way round, so it sways, not swings on a hinge. */
      cross: z.number().min(0).max(1).default(0.4).meta({ step: 0.05 }),
      /** Leaves a blow of an axe brings down, against a good shake. */
      chopLeaves: z.number().min(0).max(2).default(0.35).meta({ step: 0.05 }),
    })
    .prefault({}),
  /** What comes down from a tree: how long it falls (s), how high it hops (share of the fall), one after another (s), how far it turns over (rad). */
  fall: z
    .object({
      seconds: z.number().min(0.1).max(2).default(0.5).meta({ step: 0.05 }),
      bounce: z.number().min(0).max(0.5).default(0.07).meta({ step: 0.01 }),
      /** How flat it is pressed as it lands (0…1), and how big it hangs on its branch against what is picked up. */
      squash: z.number().min(0).max(0.6).default(0.24).meta({ step: 0.02 }),
      hung: z.number().min(0.1).max(2).default(0.72).meta({ step: 0.02 }),
      gap: z.number().min(0).max(1).default(0.12).meta({ step: 0.02 }),
      roll: z.number().min(0).max(12).default(2.4).meta({ step: 0.1 }),
    })
    .prefault({}),
  /** Chopped wood springs from this high on the trunk, a chip from this high on a stone; what is dug up jumps this high (blocks). */
  spring: z
    .object({
      tree: z.number().min(0).max(4).default(0.35).meta({ step: 0.05 }),
      rock: z.number().min(0).max(4).default(0.5).meta({ step: 0.05 }),
      dug: z.number().min(0).max(4).default(0.8).meta({ step: 0.05 }),
      /** What is dug up starts from this high in the cell it lay under (blocks). */
      hole: z.number().min(0).max(2).default(0.7).meta({ step: 0.05 }),
    })
    .prefault({}),
  /** Snow on a crown comes down when the tree is shaken or chopped: it lies on one if it lies this deep (blocks) out from under it, and falls from up in the crown (`shape.snowReach`, `snowHeight`); the tree is found `crown` blocks around its foot (less than to the next tree), and is bare till it gathers again. */
  snow: z
    .object({
      deep: z.number().min(0).max(0.2).default(0.01).meta({ step: 0.005 }),
      crown: z.number().min(0.1).max(2).default(0.6).meta({ step: 0.1 }),
    })
    .prefault({}),
  /** Size of grown trees: blocks per voxel of the tree's model. 1/6: a grown tree is 3.7–5.2 blocks, about three
   * heights of the player (docs/20-visual-rules.md, «Масштаб»). What has to fit the tree goes with it: `shape`. */
  treeScale: z
    .number()
    .min(0.03)
    .max(0.2)
    .default(1 / 6)
    .meta({ label: 'tree scale', step: 0.005 }),
  shape: Shape,
  /** A log cut up with an axe, or driftwood picked apart, gives this much wood. */
  logWood: z.number().int().min(0).max(10).default(2).meta({ label: 'wood of a log', step: 1 }),
  /** Sticks lying under the trees: so many more every morning, and no more than `max` at a time (shaken down ones too). */
  sticks: z
    .object({
      perDayPer1000: density(1.11, 'sticks a day'),
      maxPer1000: density(2.22, 'sticks at most'),
      item: z.string().default('core:stick'),
      /** What each may look like. */
      models: z.array(z.string()).default(['core:stick', 'core:stick_branch', 'core:stick_log', 'core:stick_twig']),
    })
    .prefault({}),
  digSpotsPer1000: density(0.635, 'dig spots a day'),
  /** On an island with zones: how readily one comes up in each (0: never, 1: always). */
  digZones: z.record(z.string(), z.number().min(0).max(1)).default({ green: 0.4, meadow: 0.5, wood: 0.5, orchard: 0.4, wetland: 0.4, heights: 1, dunes: 1 }),
  rockHitsPerDay: z.number().int().min(1).max(20).default(5).meta({ label: 'rock hits per day', step: 1 }),
  /** Chance a hit on a rock gives iron instead of stone. */
  ironChance: z.number().min(0).max(1).default(0.2).meta({ label: 'rock iron chance', step: 0.05 }),
  /** Chance a dig spot holds a fossil (otherwise iron). */
  fossilChance: z.number().min(0).max(1).default(0.75).meta({ label: 'dig spot fossil chance', step: 0.05 }),
  daysPerStage: z.number().int().min(1).max(30).default(DEFAULT_RULES.daysPerStage).meta({ label: 'days per growth stage', step: 1 }),
  fruitDays: z.number().int().min(1).max(30).default(DEFAULT_RULES.fruitDays).meta({ label: 'days per fruit', step: 1 }),
  /** As many fruit as a tree holds (the models have three places for them). */
  fruitMax: z.number().int().min(0).max(3).default(DEFAULT_RULES.fruitMax).meta({ label: 'fruit per tree', step: 1 }),
  /** Felling a tree: so many blows of an axe by someone who has eaten (`energy`), so many portions spent. */
  fell: z
    .object({
      blows: z.number().int().min(1).max(20).default(3).meta({ step: 1 }),
      cost: z.number().int().min(0).max(10).default(1).meta({ step: 1 }),
      /** How it goes over: from the last blow to the ground (s), how far (rad), and how soon it is gone from there (s). */
      fall: z
        .object({
          seconds: z.number().min(0.2).max(4).default(1.35).meta({ step: 0.05 }),
          over: z.number().min(0.3).max(1.57).default(1.3).meta({ step: 0.02 }),
          fade: z.number().min(0.05).max(3).default(0.45).meta({ step: 0.05 }),
          /** Leaves that fly up as it lands: so many of the crown's first colour, so many of its last (1: a burst as it is). */
          leaves: z.number().min(0).max(5).default(1.6).meta({ step: 0.1 }),
          leavesToo: z.number().min(0).max(5).default(0.8).meta({ step: 0.1 }),
        })
        .prefault({}),
      /** The stump comes in this share as wide as it is (the trunk's width), and gets its own in this long (s). */
      stump: z
        .object({
          seconds: z.number().min(0.01).max(2).default(0.35).meta({ step: 0.05 }),
          from: z.number().min(0.3).max(1).default(0.78).meta({ step: 0.02 }),
          /** Chips that fly at the last blow (1: a burst as it is). */
          chips: z.number().min(0).max(5).default(2).meta({ step: 0.1 }),
        })
        .prefault({}),
    })
    .prefault({}),
  woodPerDay: z.number().int().min(1).max(20).default(DEFAULT_RULES.woodPerDay).meta({ label: 'wood per tree per day', step: 1 }),
})
export type Config = z.infer<typeof Config>
