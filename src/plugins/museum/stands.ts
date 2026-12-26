/**
 * What the museum's cases are like (`museum:stands`, content/museum/museum.stands.json5): a tank of water, an open scene
 * with what grows there, a dig, a cabinet. A layout names one for each of its characters; what is put in it is measured
 * from its back left corner as one stands before it, whichever wall it is at.
 */
import { z, type RegistryEntry } from '@sdk'

const Surface = z.object({ material: z.string(), color: z.string() })
const Hex = z.string()

/** Along it, up from its top, out from its back (blocks); degrees round, size. */
const Spot = z.tuple([z.number(), z.number(), z.number(), z.number().optional(), z.number().optional()])

export const StandSchema = z.object({
  id: z.string(),
  /** Its plinth: how high it is, and what of. */
  high: z.number().min(0.01).max(2).default(0.4),
  body: Surface.default({ material: 'museum:panel', color: '#b98258' }),
  top: Surface.default({ material: 'museum:marble', color: '#fbf8f2' }),
  /** Glass over it, so high (0: it is open), and the bars it is held in. */
  glass: z.number().min(0).max(3.4).default(0),
  frame: Surface.default({ material: 'core:painted', color: '#3c5a6e' }),
  /** The posts of the glass stand this far apart (blocks). */
  bay: z.number().min(0.5).default(3),
  /** Each cell of it a case by itself, filled as another stand is, by whom it is for: water for a fish, moss for an insect, velvet for the rest. */
  apart: z.object({ fish: z.string(), bug: z.string(), other: z.string() }).optional(),
  /** Shelves with a back and a niche for every cell: how high it stands, and the shelves the rounds of those shown go to (blocks over its plinth). */
  cabinet: z.object({ high: z.number().min(0.3).max(3), shelves: z.array(z.number()).min(1), back: Surface }).optional(),
  /** The ground in it: what it is of, its colour at the front and at the back, how high its bumps are, how much it rises towards the back. */
  ground: z
    .object({
      material: z.string(),
      color: Hex,
      back: Hex.optional(),
      bumps: z.number().min(0).max(0.5).default(0.06),
      rise: z.number().min(0).max(1.5).default(0),
    })
    .optional(),
  /** Water in it, to this share of its glass: its colour near and deep; `wall`: behind it is no glass but the deep. */
  water: z.object({ near: Hex, deep: Hex, full: z.number().min(0.1).max(1).default(0.93), wall: z.boolean().default(false) }).optional(),
  /** How big a fossil, an insect, a mineral is here: its longest side (blocks). */
  size: z.number().min(0.1).max(2).default(0.7),
  /** Each turned a little its own way (degrees, no further than this). */
  turn: z.number().min(0).max(180).default(12),
  /** A colour for the shapes of those not here yet. */
  missing: Hex.default('#8f8a80'),
  /** What stands in it. `every`: again and again along it, so many blocks apart; `lamp`: it gives light; `soft`: a fish brushes through its leaves, round the others it goes. */
  things: z
    .array(
      z.object({
        model: z.string(),
        palette: z.record(z.string(), z.string()).optional(),
        at: z.array(Spot).min(1),
        every: z.number().min(0.5).optional(),
        lamp: z.boolean().default(false),
        soft: z.boolean().default(false),
      }),
    )
    .default([]),
  /**
   * Where those shown sit: the first at the first cell of the case, and so on, the next round after the last cell. `on`: a
   * thing drawn under it (`top`: how high it carries it); `trunk`: on the bark of a trunk standing at (along, out), so thick,
   * at so many degrees round it. `roam`: how far it walks about; `wide`: what it stands on ends that far from its middle.
   */
  perches: z
    .array(
      z.object({
        at: Spot,
        on: z.string().optional(),
        palette: z.record(z.string(), z.string()).optional(),
        top: z.number().default(0),
        trunk: z.tuple([z.number(), z.number(), z.number()]).optional(),
        roam: z.number().min(0).max(1).default(0),
        wide: z.number().min(0).max(1).default(0),
      }),
    )
    .default([]),
})
export type StandDef = z.infer<typeof StandSchema> & RegistryEntry

/** For a stand nobody described. */
export const PLAIN: StandDef = StandSchema.parse({ id: 'museum:plain' })
