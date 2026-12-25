import { z } from 'zod'

/** Rooms (museum, houses): how they look while the player is inside. */
export const interiorConfig = z
  .object({
    /** How fast a closed room rolls away with the world (0: straight walls and a flat floor; open-air places keep the island's `style.curvature`). */
    curvature: z.number().min(0).max(0.04).default(0).meta({ label: 'room curvature', step: 0.0005 }),
    /** What is seen past a room's walls, by the hour of light (in order, round midnight): at the top of the picture, at its foot, and the glow behind the room. */
    backdrop: z
      .array(z.object({ t: z.number().min(0).max(24), top: z.string(), bottom: z.string(), glow: z.string() }))
      .min(1)
      .default([
        { t: 0, top: '#101e2a', bottom: '#17241f', glow: '#2e362c' },
        { t: 5, top: '#18283a', bottom: '#232d2a', glow: '#3d443a' },
        { t: 7, top: '#75809c', bottom: '#b8937f', glow: '#cfa98c' },
        { t: 9, top: '#647d8a', bottom: '#827e6e', glow: '#a29b85' },
        { t: 15.5, top: '#647a86', bottom: '#867c68', glow: '#a89a7c' },
        { t: 18, top: '#75607c', bottom: '#b07f68', glow: '#c99873' },
        { t: 19.6, top: '#2b2a48', bottom: '#46364a', glow: '#614858' },
        { t: 21, top: '#101e2a', bottom: '#17241f', glow: '#2e362c' },
      ]),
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
    /** A room too big for the picture is come into no nearer than this. */
    hallZoom: z.number().min(0.5).max(8).default(3.8).meta({ label: 'hall zoom', step: 0.1 }),
    /** The room in the picture (`roomFrame.ts`): how far its walls may come in from the picture's edges, how far from the
     * middle the player may be (shares of half the picture), how much of the nearest corner may stick out at its foot;
     * and what share of a room's height a picture it fills shows (1: all of it, up to the tops of the far walls). */
    frame: z
      .object({
        edge: z.number().min(0).max(1).default(0.25).meta({ step: 0.05 }),
        safe: z.number().min(0.1).max(0.95).default(0.52).meta({ step: 0.02 }),
        crop: z.number().min(0).max(1).default(0.12).meta({ step: 0.02 }),
        high: z.number().min(0.3).max(1).default(0.84).meta({ label: 'height shown', step: 0.02 }),
      })
      .prefault({}),
    zoomGlide: z.number().min(0).max(2).default(0.45).meta({ label: 'room zoom glide (s)', step: 0.05 }),
  })
  .prefault({})
