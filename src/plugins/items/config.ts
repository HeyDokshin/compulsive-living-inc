/** What the pockets are like (panel F2; `config/items.json5` overrides). */
import { z } from '@sdk'
import { AsideConfig } from './aside'
import { TossConfig } from './ground'

export const Kit = z.array(z.object({ id: z.string(), count: z.number().int().min(1) }))

export const Config = z.object({
  pocketSize: z.number().int().min(1).max(60).default(24).meta({ label: 'pocket slots', step: 1 }),
  /** Cells of the quick bar: the first slots, shown in the dock (keys 1…9) and under the pockets. */
  hotbarSize: z.number().int().min(0).max(9).default(6).meta({ label: 'quick bar slots', step: 1 }),
  /** Cells in a row of the pockets' window. */
  columns: z.number().int().min(2).max(12).default(6).meta({ label: 'pocket columns', step: 1 }),
  /** …on a low screen (a phone on its side). */
  columnsLow: z.number().int().min(2).max(12).default(8),
  /** The chosen thing's picture beside them, px. */
  look: z.number().int().min(96).max(1024).default(460),
  /** The order "tidy up" puts things in: by the first of these tags a thing has, the rest after them. */
  sortTags: z
    .array(z.string())
    .default([
      '#core:tools',
      '#core:fruits',
      '#core:materials',
      '#core:beach_finds',
      '#collection:fish',
      '#collection:bugs',
      '#collection:fossils',
      '#collection:minerals',
    ]),
  /** Things with this tag go to the quick bar first when they come into the pockets. */
  quickTag: z.string().default('#core:tools'),
  /** Entities spawned with this component get pockets and the starting kit. */
  giveTo: z.string().default('player'),
  startingKit: Kit.default([
    { id: 'core:shovel', count: 1 },
    { id: 'core:axe', count: 1 },
    { id: 'core:net', count: 1 },
    { id: 'core:fishing_rod', count: 1 },
    { id: 'core:watering_can', count: 1 },
    { id: 'balloons:slingshot', count: 1 },
    { id: 'core:apple', count: 3 },
  ]),
  /** What the starting kit was before islands kept track of it: islands from then get what has been added since. */
  legacyKit: z.array(z.string()).default(['core:shovel', 'core:axe', 'core:net', 'core:fishing_rod', 'core:watering_can', 'core:apple']),
  shellsPer1000: z.number().min(0).max(20).default(1.9).meta({ label: 'shells on beaches per 1000 cells of land', step: 0.1 }),
  /** …and as many of them at most come back with the tide every day, where some were gathered. */
  tidePer1000: z.number().min(0).max(20).default(0.9).meta({ label: 'shells a day per 1000 cells of land', step: 0.1 }),
  pickupToasts: z.boolean().default(true).meta({ label: 'pickup toasts' }),
  heldScale: z.number().min(0.2).max(3).default(1.2).meta({ label: 'held item scale', step: 0.05 }),
  /** Things that aren't tools and don't say how big they are held, times `heldScale`. */
  smallScale: z.number().min(0.1).max(2).default(0.45).meta({ label: 'held small things', step: 0.05 }),
  /** What is set out somewhere (furniture) is carried as a small copy of itself: at most this long, wide and high (blocks). */
  heldPiece: z.number().min(0.1).max(2).default(0.44).meta({ label: 'held furniture, at most', step: 0.02 }),
  /** …and this far over the palm. */
  heldPieceLift: z.number().min(0).max(0.3).default(0.04).meta({ label: 'held furniture, over the palm', step: 0.01 }),
  /** Seconds a thing in the hand takes to turn (to work with it, to be shown). */
  heldTurn: z.number().min(0.01).max(1).default(0.12).meta({ label: 'held turn (s)', step: 0.01 }),
  /** Tilt that stands a thing upright in a raised hand: on a skinned character, on a rig. */
  shownTilt: z.number().default(1.85).meta({ step: 0.05 }),
  shownTiltRig: z.number().default(2.9).meta({ step: 0.05 }),
  aside: AsideConfig,
  /** How a thing thrown down, sprung out of a stone or let fall comes to the ground. */
  toss: TossConfig,
  /** Seconds between glints on items lying nearby (0 = none). */
  glintEvery: z.number().min(0.2).max(30).default(1.4).meta({ label: 'glint every (s)', step: 0.1 }),
})
export type Config = z.infer<typeof Config>
