import { z } from 'zod'

export const audioConfig = z
  .object({
    muted: z.boolean().default(false),
    master: z.number().min(0).max(1).default(0.8).meta({ step: 0.01 }),
    sfx: z.number().min(0).max(1).default(0.9).meta({ step: 0.01 }),
    ui: z.number().min(0).max(1).default(0.7).meta({ step: 0.01 }),
    ambient: z.number().min(0).max(1).default(0.6).meta({ step: 0.01 }),
    music: z.number().min(0).max(1).default(0.5).meta({ step: 0.01 }),
    hearingRange: z.number().min(4).max(100).default(26).meta({ label: 'hearing range (blocks)', step: 1 }),
    /** Echo inside rooms: the delay between reflections (s) and how long they ring on. */
    echoDelay: z.number().min(0.02).max(0.5).default(0.09).meta({ label: 'echo delay (s)', step: 0.005 }),
    echoTail: z.number().min(0).max(0.9).default(0.55).meta({ label: 'echo tail', step: 0.01 }),
  })
  .prefault({})
