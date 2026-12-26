/** How each kind of place on a new island is planted (panel F2). */
import { z } from '@sdk'

/** So many per 1000 cells of the place; `grove`: trees that stand together, `apart`: the least way between two (blocks). */
const place = (v: { per1000: number; grove?: number; apart?: number; stumps?: number; logs?: number; drift?: number }) =>
  z
    .object({
      per1000: z.number().min(0).max(120).default(v.per1000).meta({ label: 'trees per 1000 cells', step: 0.5 }),
      grove: z
        .number()
        .int()
        .min(1)
        .max(40)
        .default(v.grove ?? 1)
        .meta({ step: 1 }),
      apart: z
        .number()
        .min(1)
        .max(8)
        .default(v.apart ?? 2.6)
        .meta({ step: 0.1 }),
      stumps: z
        .number()
        .min(0)
        .max(20)
        .default(v.stumps ?? 0)
        .meta({ step: 0.5 }),
      logs: z
        .number()
        .min(0)
        .max(20)
        .default(v.logs ?? 0)
        .meta({ step: 0.5 }),
      /** Driftwood, on its sand. */
      drift: z
        .number()
        .min(0)
        .max(40)
        .default(v.drift ?? 0)
        .meta({ step: 0.5 }),
    })
    .prefault({})

export const Planting = z
  .object({
    green: place({ per1000: 3, apart: 4 }),
    meadow: place({ per1000: 4, grove: 4, apart: 1.8 }),
    wood: place({ per1000: 60, grove: 13, apart: 1.75, stumps: 4, logs: 5 }),
    /** (in rows: `rows`) */
    orchard: place({ per1000: 0 }),
    wetland: place({ per1000: 9, grove: 5, apart: 1.8, logs: 2 }),
    heights: place({ per1000: 14, grove: 6, apart: 1.8, stumps: 1 }),
    dunes: place({ per1000: 5, grove: 3, apart: 1.8, drift: 6 }),
    /** The green keeps its middle open: its trees stand this near its edge (cells). */
    rim: z.number().int().min(0).max(12).default(3).meta({ step: 1 }),
    /** Share of a grove that is of its leading kind, and of the trees that stand by themselves. */
    lead: z.number().min(0).max(1).default(0.74).meta({ step: 0.02 }),
    lone: z.number().min(0).max(1).default(0.08).meta({ step: 0.02 }),
    /** How wide a grove is against the least its trees need. */
    spread: z.number().min(0.7).max(3).default(1).meta({ step: 0.05 }),
    /** An island has at least so many fruit trees, those its orchards lack in groves of so many in the meadows. */
    fruitPer1000: z.number().min(0).max(20).default(2.6).meta({ label: 'fruit trees per 1000 cells', step: 0.1 }),
    fruitGrove: z.number().int().min(1).max(20).default(6).meta({ label: 'fruit trees in a grove', step: 1 }),
    /** What lies there has sunk so far into the ground (blocks). */
    sunk: z.number().min(0).max(0.3).default(0.06).meta({ step: 0.01 }),
    /** Stumps and logs keep so many cells off any building. */
    offHouses: z.number().int().min(0).max(10).default(3).meta({ step: 1 }),
    /** No tree or stone so many cells before the door of a building, nor right beside that way. */
    offDoors: z.number().int().min(0).max(10).default(3).meta({ step: 1 }),
    /** An orchard: a tree every so many cells along a row (one more between rows), how often one is a step off its place, and missing. */
    rows: z
      .object({
        row: z.number().int().min(2).max(8).default(4).meta({ step: 1 }),
        stray: z.number().min(0).max(1).default(0.28).meta({ step: 0.02 }),
        gaps: z.number().min(0).max(1).default(0.14).meta({ step: 0.02 }),
      })
      .prefault({}),
    /** A tree of old age is this many times as big as a grown one. */
    old: z.number().min(1).max(3).default(2.1).meta({ label: 'old tree size', step: 0.05 }),
  })
  .prefault({})
export type PlantingRules = z.infer<typeof Planting>
