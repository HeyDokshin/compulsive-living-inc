/** What one looks like, to be kept or sent: all that is chosen of a character, and what of it can be put on here. Pure. */
import { ClothSchema, Dye, WEAR, z, type WearSlot } from '@sdk'
import type { Model } from './dress'
import { ownOf } from './own'
import { placeOf, type Stock } from './options'

const Id = z
  .string()
  .regex(/^[^\s:]+:\S+$/)
  .max(80)
/** (kept with the island: whatever changes its shape raises the version of the closet and of the code) */
export const OutfitSchema = z.object({
  skin: Id,
  /** Whose head is on it, if not its own. */
  head: Id.optional(),
  palette: z.record(z.string().regex(/^[a-zA-Z]$/), Dye),
  /** By the channel, the slot or the patch it is. */
  clothing: z.record(z.string().max(16), ClothSchema),
  wear: z.record(z.string().max(16), Id),
  /** How they are built, their eyes and brows, what is drawn on the face (each only if it is not as it was made). */
  build: z.object({ height: z.number().optional(), head: z.number().optional(), girth: z.number().optional() }).optional(),
  face: z.record(z.string().max(16), z.union([z.string().max(16), z.number(), z.boolean()])).optional(),
  marks: z.array(z.object({ id: Id, color: Dye.optional(), strength: z.number().optional(), side: z.enum(['left', 'right', 'both']).optional() })).optional(),
})
export type Outfit = z.infer<typeof OutfitSchema>

export const outfitOf = ({ ref: skin = '', head, palette = {}, clothing = {}, wear = {}, build, face, marks }: Model): Outfit => ({
  skin,
  ...(head ? { head } : {}),
  palette,
  clothing,
  wear,
  ...(build && Object.keys(build).length ? { build } : {}),
  ...(face && Object.keys(face).length ? { face } : {}),
  ...(marks?.length ? { marks } : {}),
})

const entriesOf = (v: unknown): Array<[string, unknown]> => (v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v) : [])

/**
 * An outfit from elsewhere (a code, a save of another time) as it can be worn here: a body nobody has now gives way to the
 * first there is, a head it does not take to its own; what is broken, unknown or has no place on the body is left out (then
 * it is not `whole`). Null: there are no bodies.
 */
export function mend(raw: { [K in keyof Outfit]?: unknown }, { options, looks, bodyOf, headsOf, wears }: Stock): { outfit: Outfit; whole: boolean } | null {
  const skin = (looks.find((o) => o.skin === raw.skin) ?? looks[0])?.skin
  if (!skin) return null
  const head = headsOf(skin).find((id) => id === raw.head && id !== skin)
  const body = bodyOf(skin, head)
  const { colors, fur, slots, patches } = body
  const letters = slots.map((slot) => WEAR[slot].key as string)
  const isSlot = (name: string): name is WearSlot => (slots as readonly string[]).includes(name)
  const { own, whole: all } = ownOf(raw, body)
  let whole = all && skin === raw.skin && (raw.head === undefined || raw.head === (head ?? skin))
  const kept = <T>(of: unknown, read: (key: string, value: unknown) => T | undefined): Record<string, T> =>
    Object.fromEntries(
      entriesOf(of).flatMap(([key, value]) => {
        const got = read(key, value)
        if (got === undefined) whole = false
        return got === undefined ? [] : [[key, got]]
      }),
    )
  const taken = new Set<unknown>()
  const outfit = {
    skin,
    ...(head ? { head } : {}),
    palette: kept(raw.palette, (key, value) => (Object.hasOwn(colors, key) || letters.includes(key) ? Dye.safeParse(value).data : undefined)),
    clothing: kept(raw.clothing, (key, value) =>
      (Object.hasOwn(colors, key) && !fur.has(key)) || isSlot(key) || (patches as readonly string[]).includes(key)
        ? ClothSchema.safeParse(value).data
        : undefined,
    ),
    wear: kept(raw.wear, (slot, model) => {
      if (!isSlot(slot) || taken.has(placeOf(slot))) return undefined
      if (!options.some((o) => o.kind === 'thing' && o.slot === slot && o.model && o.model === model && wears(body, o))) return undefined
      taken.add(placeOf(slot))
      return model as string
    }),
    ...own,
  }
  return { outfit, whole }
}
