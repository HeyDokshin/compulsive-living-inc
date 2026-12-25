/** What content/projects holds: the projects and their stages. */
import { PLACE_KINDS, z } from '@sdk'
import type { RegistryEntry } from '@sdk'

export const HOUSE_SIZE = { w: 7, d: 5 } as const

export const ProjectSchema = z.looseObject({
  id: z.string(),
  order: z.number(),
  /** Text keys. */
  title: z.string(),
  about: z.string(),
  /** What it is, in small letters, among other news; and the sentence that names several stages which came up before the newest one (`{list}`). */
  what: z.string().optional(),
  before: z.string().optional(),
  /** The kind of place it is laid along, and for how many cells at most. */
  place: z.enum(PLACE_KINDS),
  length: z.number().int().min(1),
  /** What it is built on: a block's id or a `#tag`. */
  ground: z.string().optional(),
  landmark: z.string().optional(),
  /** The picture on its signs (`drawings`). */
  picture: z.string().optional(),
  site: z
    .discriminatedUnion('kind', [
      z.object({ kind: z.literal('house'), w: z.literal(HOUSE_SIZE.w), d: z.literal(HOUSE_SIZE.d) }),
      z.object({ kind: z.literal('lookout'), w: z.literal(5), d: z.literal(3) }),
      z.object({ kind: z.literal('dock'), length: z.number().int().min(3).max(12) }),
    ])
    .optional(),
  bench: z.string().optional(),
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
  /** What it left behind, in small letters: named when a later stage is told of at the same time. */
  did: z.string().optional(),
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
  /** Scene that tells of it. */
  scene: z.string(),
})

export type ProjectDef = z.infer<typeof ProjectSchema> & RegistryEntry
export type StageDef = z.infer<typeof StageSchema> & RegistryEntry
