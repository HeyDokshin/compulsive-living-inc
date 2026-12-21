import { z } from 'zod'

/** Rooms (museum, houses): how they look while the player is inside. */
export const interiorConfig = z
  .object({
    background: z.string().default('#2e2630').meta({ color: true }),
    /** Ambient light inside never drops below this (rooms stay readable at night). */
    minAmbient: z.number().min(0).max(3).default(0.95).meta({ label: 'min ambient', step: 0.05 }),
    /** Sun inside, as a share of outside (walls and roof keep most of it out). */
    sun: z.number().min(0).max(2).default(0.55).meta({ step: 0.05 }),
    /** Room walls: soft-edged but crisp (less rounding than the island). */
    mesh: z
      .object({
        subdiv: z.number().int().min(1).max(5).default(3).meta({ step: 2 }),
        ao: z.number().min(0).max(1).default(0.5).meta({ label: 'crease shade', step: 0.05 }),
      })
      .prefault({}),
    /** The loading veil: seconds to cover the screen and to uncover it, and how long meshing may show no
     * progress before its workers count as stalled and are replaced. A slow machine (software GL, an old
     * phone) can take several seconds over one chunk: a short wait ends workers that were only busy. */
    veilIn: z.number().min(0).max(2).default(0.35).meta({ label: 'veil in (s)', step: 0.05 }),
    veilOut: z.number().min(0).max(2).default(0.5).meta({ label: 'veil out (s)', step: 0.05 }),
    maxWait: z.number().min(0.2).max(60).default(25).meta({ label: 'max wait (s)', step: 0.1 }),
    /** How much a room echoes when its definition doesn't say (0 none … 1 a stone hall). */
    echo: z.number().min(0).max(1).default(0.15).meta({ step: 0.01 }),
    /** Minimum cozy zoom inside rooms, and how smoothly the camera glides into it. */
    minZoom: z.number().min(0.5).max(8).default(3.2).meta({ label: 'room min zoom', step: 0.1 }),
    zoomGlide: z.number().min(0).max(2).default(0.45).meta({ label: 'room zoom glide (s)', step: 0.05 }),
  })
  .prefault({})
