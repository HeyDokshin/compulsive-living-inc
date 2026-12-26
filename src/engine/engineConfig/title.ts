import { z } from 'zod'

export const titleConfig = z
  .object({
    /** Title screen on start (off: straight into the latest island). */
    enabled: z.boolean().default(true),
    zoom: z.number().min(0.1).max(8).default(1.15).meta({ step: 0.05 }),
    /** The camera drifts in a circle around the island middle (blocks, degrees per second). */
    orbit: z.number().min(0).max(60).default(6).meta({ step: 1 }),
    orbitSpeed: z.number().min(0).max(30).default(2.5).meta({ label: 'orbit speed°', step: 0.1 }),
    /** Seconds of the slow zoom-in when the game starts. */
    maxWait: z.number().min(1).max(120).default(30),
    /** …and this long at most (s) for the house and what stands far off to be drawn once beforehand: a thing seen for the first time stops the picture. */
    readyWait: z.number().min(0).max(30).default(4),
    glide: z.number().min(0).max(6).default(2).meta({ label: 'glide-in (s)', step: 0.1 }),
    /** The village stands this far right of the middle (share of the picture's width): the logo and the menu have the left. Less in a narrow window, none in an upright one. */
    shift: z.number().min(-0.4).max(0.4).default(0.22).meta({ step: 0.01 }),
    /** Light of the backdrop: this hour (sunset, windows lighting up); -1 — the clock's own. */
    hour: z.number().min(-1).max(24).default(18.1).meta({ step: 0.1 }),
    /** Circle the village (the buildings' middle) instead of the island's middle. */
    village: z.boolean().default(true),
    /** Things standing on at least this many cells count as buildings. */
    buildingCells: z.number().int().min(1).max(64).default(6).meta({ step: 1 }),
  })
  .prefault({})
