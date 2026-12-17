/** What content/projects holds: the projects and their stages. */
import { PLACE_KINDS, z } from '@sdk'
import type { RegistryEntry } from '@sdk'

export const ProjectSchema = z.looseObject({
  id: z.string(),
  order: z.number(),
  /** Text keys. */
  title: z.string(),
  about: z.string(),
  /** The kind of place it is laid along, and for how many cells at most. */
  place: z.enum(PLACE_KINDS),
  length: z.number().int().min(1),
  reward: z.object({
    bells: z.number().int().min(0).default(0),
    items: z.array(z.object({ item: z.string(), count: z.number().int().min(1).default(1) })).default([]),
  }),
})

export const StageSchema = z.looseObject({
  id: z.string(),
  project: z.string(),
  order: z.number(),
  title: z.string(),
  need: z.number().int().min(1),
  accepts: z
    .array(
      z.object({
        do: z.enum(['item', 'bells', 'talk']),
        item: z.string().optional(),
        label: z.string().optional(),
        per: z.number().int().min(1).default(1),
        worth: z.number().int().min(1),
      }),
    )
    .min(1),
  build: z.enum(['markers', 'deck', 'furnish', 'open']),
  /** Scene played when it appears. */
  scene: z.string(),
})

export type ProjectDef = z.infer<typeof ProjectSchema> & RegistryEntry
export type StageDef = z.infer<typeof StageSchema> & RegistryEntry
