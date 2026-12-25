/** The tuning of the community projects. */
import { z } from '@sdk'

export const Config = z.object({
  retrySeconds: z.number().min(1).max(60).default(5),
  /** Cells of a trail from one stake, lamp or bench to the next. */
  markerEvery: z.number().int().min(1).max(20).default(4).meta({ label: 'stake every (cells)', step: 1 }),
  lampEvery: z.number().int().min(1).max(20).default(6).meta({ label: 'lamp every (cells)', step: 1 }),
  benchEvery: z.number().int().min(1).max(20).default(8).meta({ label: 'bench every (cells)', step: 1 }),
  /** At which cell the first lamp and the first bench stand. */
  lampFirst: z.number().int().min(0).max(20).default(1).meta({ label: 'first lamp (cell)', step: 1 }),
  benchFirst: z.number().int().min(0).max(20).default(3).meta({ label: 'first bench (cell)', step: 1 }),
  /** The earth round a post that stands on a beach. */
  sand: z.string().default('#cdb07c').meta({ label: 'sand by a post', color: true }),
  /** What a shovel gets for a cell of a trail's planks. */
  plank: z.string().default('landscaping:wood'),
  /** Neighbours who come for a walk on a finished trail each day, and between which hours. */
  strollers: z.number().int().min(0).max(10).default(2).meta({ step: 1 }),
  strollFrom: z.number().min(0).max(24).default(17).meta({ label: 'stroll from (hour)', step: 0.5 }),
  strollTo: z.number().min(0).max(24).default(20).meta({ label: 'stroll to (hour)', step: 0.5 }),
  /** A walk goes so many cells on, then they stand for a while: minutes from one leg to the next. */
  strollCells: z.number().int().min(1).max(40).default(7).meta({ label: 'stroll leg (cells)', step: 1 }),
  strollMinutes: z.number().min(0.2).max(60).default(1).meta({ label: 'stroll leg (min)', step: 0.1 }),
  /** The telescope while one looks through it: how far it rises (degrees), how far to either side it seeks, in how long (s). */
  scopeRise: z.number().min(0).max(50).default(24).meta({ label: 'telescope rises (deg)', step: 1 }),
  scopeSeek: z.number().min(0).max(60).default(16).meta({ label: 'telescope seeks (deg)', step: 1 }),
  scopeRound: z.number().min(4).max(120).default(22).meta({ label: 'telescope seeks, there and back (s)', step: 1 }),
  /** The greenhouse: the lamps at its door (how bright, how many blocks they reach), and how long the walls take to go when one comes in (s). */
  glassLamp: z.number().min(0).max(4).default(1.1).meta({ label: 'greenhouse lamps', step: 0.1 }),
  glassReach: z.number().min(1).max(12).default(4.5).meta({ label: 'greenhouse lamps reach', step: 0.5 }),
  glassFade: z.number().min(0.01).max(2).default(0.22).meta({ label: 'greenhouse walls go (s)', step: 0.02 }),
})
export type ProjectsConfig = z.infer<typeof Config>
