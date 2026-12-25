import { FinishSchema, z } from '@sdk'

/** What an entity that is a decor piece keeps: which piece, how it looks. */
export const DecorComponent = z.object({ finish: FinishSchema.optional(), piece: z.string(), variant: z.string(), pattern: z.string().optional() })

/** 2: `finish`, the paint of this one piece. One from before has none and stays as it was. */
export const DECOR_SAVED = { version: 2, migrations: { 1: (old: unknown) => old } }
