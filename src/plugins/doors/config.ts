import { z } from '@sdk'

export const DoorsConfig = z.object({
  /** Going in: the door swings for this long before the screen is covered (s). */
  before: z.number().min(0).max(2).default(0.55).meta({ label: 'opens before (s)', step: 0.05 }),
  /** Come out, one has this long to step off the threshold before it swings to (s). */
  after: z.number().min(0).max(5).default(1).meta({ label: 'shuts after (s)', step: 0.05 }),
  /** Who goes in stands no farther from the door than this (blocks). */
  reach: z.number().min(0.5).max(8).default(3.5).meta({ step: 0.1 }),
  /** How a door swings: times a second there and back, and how long it goes on shaking. */
  beats: z.number().min(0.1).max(6).default(0.85).meta({ step: 0.05 }),
  rings: z.number().min(0).max(0.95).default(0.12).meta({ step: 0.01 }),
  /** Shutters are over the windows between these hours; no two houses at the same minute (`spread`, hours). */
  shutters: z
    .object({
      from: z.number().min(0).max(24).default(22).meta({ label: 'shut from (h)', step: 0.25 }),
      to: z.number().min(0).max(24).default(6.5).meta({ label: 'shut to (h)', step: 0.25 }),
      spread: z.number().min(0).max(3).default(0.8).meta({ label: 'spread (h)', step: 0.05 }),
      beats: z.number().min(0.05).max(4).default(0.4).meta({ step: 0.05 }),
      rings: z.number().min(0).max(0.95).default(0.2).meta({ step: 0.01 }),
    })
    .prefault({}),
  /** Buildings are looked for this often (s): houses are built, moved and replaced. */
  every: z.number().min(0.2).max(20).default(2).meta({ label: 'look again (s)', step: 0.1 }),
})
export type DoorsConfig = z.infer<typeof DoorsConfig>
