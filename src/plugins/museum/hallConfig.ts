/** The numbers of the museum's halls (the `hall` part of the museum's config). */
import { z } from '@sdk'

export const HallConfig = z
  .object({
    /** Floor level of the room (the player stands one above). */
    floorY: z.number().int().min(2).max(24).default(8).meta({ label: 'floor y', step: 1 }),
    wallHeight: z.number().int().min(1).max(8).default(4).meta({ label: 'wall height', step: 1 }),
    curatorScale: z.number().min(0.3).max(3).default(1.25).meta({ label: 'curator scale', step: 0.05 }),
    /** How long a fish of each size is (blocks, from size 1), where its tank has the room. */
    fishLong: z.array(z.number().min(0.1).max(3)).min(1).default([0.36, 0.46, 0.6, 0.8, 1.05, 1.35]),
    /** How fast they swim (blocks a second), and how far to either side of their own place (blocks). */
    fishPace: z.number().min(0).max(2).default(0.3).meta({ label: 'fish pace', step: 0.02 }),
    fishRoam: z.number().min(0.2).max(6).default(2).meta({ label: 'fish roam', step: 0.1 }),
    /** The light in the tanks: by day, after dark. */
    tankLight: z.object({ day: z.number().min(0).max(2).default(0.8), night: z.number().min(0).max(2).default(0.7) }).prefault({}),
    /** The light they throw on the floor: how far (blocks), how strongly. */
    thrown: z.object({ reach: z.number().min(0).max(4).default(2), strength: z.number().min(0).max(2).default(0.55) }).prefault({}),
    /** A tank with less glass than this throws none. */
    lowGlass: z.number().min(0).max(4).default(1.2).meta({ label: 'low tank', step: 0.05 }),
    /** What stands against a wall, higher than this, goes out of sight with it when the wall is cut low. */
    lowCase: z.number().min(0).max(3).default(1.3).meta({ label: 'low case', step: 0.05 }),
    /** The stripe woven round the carpets: so far from their edge, so wide (blocks). */
    edging: z.object({ inset: z.number().min(0).max(0.4).default(0.1), wide: z.number().min(0).max(0.4).default(0.07) }).prefault({}),
    /** An insect that walks about: a turn of its round takes this long (s). */
    strollTime: z.number().min(2).max(120).default(26).meta({ label: 'insect stroll (s)', step: 1 }),
    /** The lamps in the cases. */
    lamps: z
      .object({
        color: z.string().default('#ffd49a').meta({ color: true }),
        bright: z.number().min(0).max(4).default(0.9),
        reach: z.number().min(0.5).max(12).default(4.5),
      })
      .prefault({}),
    /** Species with these tags are shown in a hall of their own (the islets' ones, in the expeditions
     * hall): the island's halls leave them out. */
    elsewhere: z.array(z.string()).default(['#expeditions:islet']),
    /** How long a case's note stays up (ms): a story (artifact, showcase, archive), a plain name. */
    storyToastMs: z.number().int().min(500).max(20000).default(4200).meta({ label: 'story note (ms)', step: 100 }),
    plainToastMs: z.number().int().min(500).max(20000).default(3600).meta({ label: 'plain note (ms)', step: 100 }),
  })
  .prefault({})
export type HallConfig = z.infer<typeof HallConfig>
