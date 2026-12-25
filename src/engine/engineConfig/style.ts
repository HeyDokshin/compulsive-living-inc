import { z } from 'zod'

/** The look: soft light, pastel grading, rolling-world curvature. */
export const styleConfig = z
  .object({
    postfx: z.boolean().default(true).meta({ label: 'post effects' }),
    toneMapping: z.enum(['neutral', 'agx', 'aces', 'none']).default('neutral').meta({ label: 'tone mapping' }),
    exposure: z.number().min(0.2).max(3).default(1.08).meta({ step: 0.01 }),
    saturation: z.number().min(0).max(2).default(1.2).meta({ step: 0.01 }),
    contrast: z.number().min(0.5).max(1.5).default(1).meta({ step: 0.01 }),
    warmth: z.number().min(-1).max(1).default(0.42).meta({ step: 0.01 }),
    lift: z.number().min(0).max(0.2).default(0.025).meta({ label: 'lift (pastel)', step: 0.005 }),
    vignette: z.number().min(0).max(1).default(0.26).meta({ step: 0.01 }),
    /** How much of the colours' strength an overcast sky takes. */
    overcastMute: z.number().min(0).max(1).default(0.26).meta({ label: 'muted when overcast', step: 0.01 }),
    /** How fast the ground rolls away from the camera's focus: at 0.02 under the usual pitch the horizon stands in the picture, with sky over it. */
    curvature: z.number().min(0).max(0.04).default(0.02).meta({ label: 'world curvature', step: 0.0005 }),
    /**
     * The same from the eyes (never more than `curvature`): looking level, the strong roll of the view from above
     * would drop the ground out from under everything a few steps ahead and leave the picture to the sky.
     */
    eyeCurvature: z.number().min(0).max(0.04).default(0.0025).meta({ label: 'world curvature, from the eyes', step: 0.0005 }),
    shadowSoftness: z.number().min(0).max(10).default(1.6).meta({ label: 'shadow softness', step: 0.25 }),
    shadowStrength: z.number().min(0).max(1).default(0.8).meta({ label: 'shadow strength', step: 0.01 }),
    /** The hero's see-through silhouette: what is lower than this over the feet (blocks: grass, a fern, a bush) hides nobody. */
    ghostCover: z.number().min(0).max(4).default(1.2).meta({ label: 'silhouette: cover from', step: 0.05 }),
    waterSpeed: z.number().min(0).max(5).default(1).meta({ label: 'water speed', step: 0.05 }),
  })
  .prefault({})
