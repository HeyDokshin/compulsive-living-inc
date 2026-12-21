/** Where the introduction is, and what it saves. */
import { z } from '@sdk'

export type Stage = 'create' | 'arrive' | 'shop' | 'home' | 'done'

const KitSchema = z.array(z.object({ id: z.string(), count: z.number().int().min(1) }))
export const SavedSchema = z.object({
  stage: z.enum(['create', 'arrive', 'shop', 'home', 'done']),
  kit: KitSchema,
  landing: z.object({ x: z.number(), z: z.number(), dx: z.number(), dz: z.number(), length: z.number() }).nullable(),
})
export type Saved = z.infer<typeof SavedSchema>
