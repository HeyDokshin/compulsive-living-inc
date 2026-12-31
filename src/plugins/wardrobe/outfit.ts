/** What one looks like, to be kept or sent: all that is chosen of a character, and what of it can be put on here. Pure. */
import { Dye, FinishSchema, WEAR, z, type WearSlot } from '@sdk'
import type { Model } from './dress'
import { placeOf, type Stock } from './options'

const Id = z
  .string()
  .regex(/^[^\s:]+:\S+$/)
  .max(80)
/** (kept with the island: whatever changes its shape raises the version of the closet and of the code) */
export const OutfitSchema = z.object({
  skin: Id,
  palette: z.record(z.string().regex(/^[a-zA-Z]$/), Dye),
  clothing: z.record(z.string().max(16), FinishSchema),
  wear: z.record(z.string().max(16), Id),
})
export type Outfit = z.infer<typeof OutfitSchema>

export const outfitOf = ({ ref: skin = '', palette = {}, clothing = {}, wear = {} }: Model): Outfit => ({ skin, palette, clothing, wear })

const entriesOf = (v: unknown): Array<[string, unknown]> => (v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v) : [])

/**
 * An outfit from elsewhere (a code, a save of another time) as it can be worn here: a body nobody has now gives way to the
 * first there is; what is broken, unknown or has no place on the body is left out (then it is not `whole`). Null: there are no bodies.
 */
export function mend(raw: { [K in keyof Outfit]?: unknown }, { options, bodyOf }: Stock): { outfit: Outfit; whole: boolean } | null {
  const bodies = options.flatMap((o) => (o.kind === 'look' ? [o.skin] : []))
  const skin = bodies.find((id) => id === raw.skin) ?? bodies[0]
  if (!skin) return null
  const { colors, slots } = bodyOf(skin)
  const letters = slots.map((slot) => WEAR[slot].key as string)
  const isSlot = (name: string): name is WearSlot => (slots as readonly string[]).includes(name)
  let whole = skin === raw.skin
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
    palette: kept(raw.palette, (key, value) => (Object.hasOwn(colors, key) || letters.includes(key) ? Dye.safeParse(value).data : undefined)),
    clothing: kept(raw.clothing, (key, value) => (Object.hasOwn(colors, key) || isSlot(key) ? FinishSchema.safeParse(value).data : undefined)),
    wear: kept(raw.wear, (slot, model) => {
      if (!isSlot(slot) || taken.has(placeOf(slot))) return undefined
      if (!options.some((o) => o.kind === 'thing' && o.slot === slot && o.model && o.model === model)) return undefined
      taken.add(placeOf(slot))
      return model as string
    }),
  }
  return { outfit, whole }
}
