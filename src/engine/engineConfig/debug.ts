import { z } from 'zod'

export const debugConfig = z
  .object({
    /** Debug panel (toggle with F2). */
    showPanel: z.boolean().default(false),
    showFps: z.boolean().default(false).meta({ label: 'show FPS' }),
    /** FPS, CPU and GPU milliseconds per frame (stats-gl; the GPU only where the browser has timer queries). */
    showGpu: z.boolean().default(false).meta({ label: 'show GPU time' }),
    showClock: z.boolean().default(true).meta({ label: 'show clock' }),
    showGrid: z.boolean().default(false),
    showAxes: z.boolean().default(false),
    showChunks: z.boolean().default(false),
  })
  .prefault({})
