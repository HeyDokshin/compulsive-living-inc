import { z } from 'zod'

/** Where things may be put on the island (see `world/siteRules.ts`). */
export const placementConfig = z
  .object({
    /** Free cells around every building. */
    clearance: z.number().int().min(0).max(4).default(1).meta({ label: 'building clearance', step: 1 }),
    /** Free cells between a house (a plot of more than one cell) and any other building: houses never stand close up. */
    gap: z.number().int().min(0).max(6).default(2).meta({ label: 'between houses', step: 1 }),
    /** The step one walks up or down (blocks): what is apart by more is not walked to. */
    step: z.number().int().min(1).max(4).default(1).meta({ step: 1 }),
    /** Nothing is put within this many cells of a drop (lower ground or water). */
    edge: z.number().int().min(0).max(4).default(1).meta({ label: 'keep off edges', step: 1 }),
    /** No room with all the rules: they are let go in this order (never: being inside something else). */
    relax: z.array(z.enum(['edge', 'clearance'])).default(['edge', 'clearance']),
    /** A building whose plot grew and has no room where it stood is put within this many cells of there, if anywhere fits. */
    growReach: z.number().int().min(1).max(40).default(12).meta({ label: 'grown building: how near', step: 1 }),
  })
  .prefault({})
