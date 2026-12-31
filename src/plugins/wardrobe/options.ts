/** What there is to choose from in the atelier: the entries of `wardrobe:options`, and what of it there is here (the pages: `pages.ts`). */
import { WEAR, z, type ModelDef, type RegistryEntry, type WearSlot } from '@sdk'

const Entry = { id: z.string(), tags: z.array(z.string()).optional() }
export const OptionSchema = z.discriminatedUnion('kind', [
  /** A ready-made body: a skinned model. */
  z.looseObject({ ...Entry, kind: z.literal('look'), name: z.string(), skin: z.string() }),
  /** A colour for a channel (`h` hair, `s` skin, `e` eyes, `t` `u` `p` `o` clothes, `a` a hat or a scarf of the body's own, and all that is put on). */
  z.looseObject({ ...Entry, kind: z.literal('color'), channel: z.string(), color: z.string() }),
  /** A thing put on, in its slot; without a model: nothing there. */
  z.looseObject({
    ...Entry,
    kind: z.literal('thing'),
    name: z.string(),
    slot: z.enum(Object.keys(WEAR) as [WearSlot, ...WearSlot[]]),
    model: z.string().optional(),
  }),
])
export type WardrobeOption = RegistryEntry & z.infer<typeof OptionSchema>
export type Look = Extract<WardrobeOption, { kind: 'look' }>
export type Thing = Extract<WardrobeOption, { kind: 'thing' }>

/** Slots that are one place on the body: what is put on there takes the place of what was. */
export const PLACES: ReadonlyArray<readonly WearSlot[]> = [['hat'], ['glasses'], ['wrap', 'neck'], ['bag']]
export const placeOf = (slot: WearSlot) => PLACES.find((slots) => slots.includes(slot))!

/** What a ready-made body lets one change. */
export interface Body {
  /** The colours of its file, by the channels that dye it. */
  colors: Readonly<Record<string, string>>
  /** Where things can be put on it (none where one of its own is in the file). */
  slots: readonly WearSlot[]
}
function bodyOf(def: ModelDef | undefined): Body {
  const { surfaces = [], eyes, attachment = [] } = def?.skinned ?? {}
  const colors: Record<string, string> = eyes?.drawn ? { e: eyes.color } : {}
  for (const s of surfaces) if (s.dye) colors[s.dye] ??= s.color
  return { colors, slots: attachment.map((fit) => fit.slot) }
}

/** What there is to dress in: all that is offered and has its model here. */
export interface Stock {
  options: readonly WardrobeOption[]
  bodyOf(skin: string): Body
}
export function stockOf(options: readonly WardrobeOption[], models: { get(id: string): ModelDef | undefined }): Stock {
  const has = (o: WardrobeOption) => o.kind === 'color' || (o.kind === 'look' ? !!models.get(o.skin)?.skinned : !o.model || !!models.get(o.model))
  return { options: options.filter(has), bodyOf: (skin) => bodyOf(models.get(skin)) }
}
