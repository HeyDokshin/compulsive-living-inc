/** The outfits kept with the island, and the colours mixed last. Pure: a list is never changed, a new one is given back. */
import { Dye, z } from '@sdk'
import { OutfitSchema, type Outfit } from './outfit'

export const NAME_LENGTH = 24

const KeptSchema = z.object({
  /** Its number, from 1: what it is called while it has no name. */
  id: z.number().int().min(1),
  name: z.string().max(NAME_LENGTH),
  outfit: OutfitSchema,
})
export type Kept = z.infer<typeof KeptSchema>

/** What the plugin saves (version 1). */
export const ClosetSchema = z.object({ outfits: z.array(KeptSchema), colors: z.array(Dye) })

/** Keep an outfit: written over number `over`, or beside the others while there are fewer than `max`. */
export function put(list: readonly Kept[], outfit: Outfit, max: number, over?: number): readonly Kept[] {
  if (over !== undefined) return list.map((k) => (k.id === over ? { ...k, outfit } : k))
  if (list.length >= max) return list
  let id = 1
  while (list.some((k) => k.id === id)) id++
  return [...list, { id, name: '', outfit }]
}

export const rename = (list: readonly Kept[], id: number, name: string): readonly Kept[] =>
  list.map((k) => (k.id === id ? { ...k, name: name.slice(0, NAME_LENGTH) } : k))

export const drop = (list: readonly Kept[], id: number): readonly Kept[] => list.filter((k) => k.id !== id)

/** The colours mixed last, this one first. */
export const mixed = (colors: readonly string[], color: string, max: number): readonly string[] =>
  [color.toLowerCase(), ...colors.filter((c) => c !== color.toLowerCase())].slice(0, max)
