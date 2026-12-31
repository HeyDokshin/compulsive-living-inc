/** What there is to choose from in the atelier: the entries of `wardrobe:options`, and how its pages lay them out. */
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
  slots: readonly string[]
}
export function bodyOf(def: ModelDef | undefined): Body {
  const { surfaces = [], eyes, attachment = [] } = def?.skinned ?? {}
  const colors: Record<string, string> = eyes?.drawn ? { e: eyes.color } : {}
  for (const s of surfaces) if (s.dye) colors[s.dye] ??= s.color
  return { colors, slots: attachment.map((fit) => fit.slot) }
}

/** What a picture of a choice shows of the character. */
export type Shot = 'face' | 'bust' | 'whole' | 'back'

export interface Section {
  id: string
  name: string
  /** What it dyes: a channel of the body… */
  channel?: string
  /** …or what is put on in these slots, chosen by pictures. */
  slots?: readonly WearSlot[]
  of?: Shot
  /** Not of cloth: only coloured. */
  hard?: boolean
  /** The camera looks at the head. */
  near?: boolean
}

export type Page = 'me' | 'face' | 'clothes' | 'things'
/** `together`: its sections stand under one another, not one at a time. */
export const PAGES: ReadonlyArray<{ id: Page; name: string; sections: readonly Section[]; together?: boolean }> = [
  { id: 'me', name: 'Облик', sections: [] },
  {
    id: 'face',
    name: 'Лицо',
    together: true,
    sections: [
      { id: 'hair', name: 'Волосы', channel: 'h', hard: true, near: true },
      { id: 'skin', name: 'Кожа', channel: 's', hard: true, near: true },
      { id: 'eyes', name: 'Глаза', channel: 'e', hard: true, near: true },
    ],
  },
  {
    id: 'clothes',
    name: 'Одежда',
    sections: [
      { id: 'top', name: 'Рубашка', channel: 't' },
      { id: 'outer', name: 'Верх', channel: 'u' },
      { id: 'legs', name: 'Брюки', channel: 'p' },
      { id: 'shoes', name: 'Обувь', channel: 'o' },
      { id: 'own', name: 'Аксессуар', channel: 'a' },
    ],
  },
  {
    id: 'things',
    name: 'Вещи',
    sections: [
      { id: 'hat', name: 'Головной убор', slots: placeOf('hat'), of: 'face', near: true },
      { id: 'glasses', name: 'Очки', slots: placeOf('glasses'), of: 'face', hard: true, near: true },
      { id: 'neck', name: 'На шее', slots: placeOf('neck'), of: 'bust' },
      { id: 'bag', name: 'Сумка', slots: placeOf('bag'), of: 'back' },
    ],
  },
]
/** What of a page this body has. */
export const sectionsOf = (page: Page, body: Body): Section[] =>
  PAGES.find((p) => p.id === page)!.sections.filter((s) => (s.channel ? s.channel in body.colors : s.slots!.some((slot) => body.slots.includes(slot))))
