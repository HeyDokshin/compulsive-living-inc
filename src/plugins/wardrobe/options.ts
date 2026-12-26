/** What there is to choose from in the atelier: the entries of `wardrobe:options`, and how its pages lay them out. */
import { z, type RegistryEntry } from '@sdk'

export type FaceStyle = Record<string, string | number | boolean>

export interface WardrobeOption extends RegistryEntry {
  kind: 'style' | 'color' | 'face' | 'look'
  name?: string
  /** style: rig part to swap and the model to put there (or `slot` + `parts` for multi-part garments) */
  part?: string
  model?: string
  slot?: string
  /** color: palette channel and value */
  channel?: string
  color?: string
  /** face: which group (eyes, gap, brows, blush, mouth) and the face style it sets */
  group?: string
  style?: FaceStyle
  /** look / multi-part style: parts to apply at once */
  parts?: Record<string, string>
  palette?: Record<string, string>
  face?: FaceStyle
  /** look: a skinned model worn instead of the rig; '' = the rig, dressed by its parts */
  skin?: string
}

const Face = z.record(z.string(), z.union([z.string(), z.number(), z.boolean()]))
export const OptionSchema = z.looseObject({
  id: z.string(),
  tags: z.array(z.string()).optional(),
  kind: z.enum(['style', 'color', 'face', 'look']),
  name: z.string().optional(),
  part: z.string().optional(),
  model: z.string().optional(),
  slot: z.string().optional(),
  channel: z.string().optional(),
  color: z.string().optional(),
  group: z.string().optional(),
  style: Face.optional(),
  parts: z.record(z.string(), z.string()).optional(),
  palette: z.record(z.string(), z.string()).optional(),
  face: Face.optional(),
  skin: z.string().optional(),
})

/** Palette channels, and what each colours. */
export const CHANNELS: Record<string, string> = {
  h: 'Цвет волос и бороды',
  s: 'Кожа',
  e: 'Цвет глаз',
  t: 'Свитер / рубашка',
  u: 'Пальто / фартук / комбинезон',
  a: 'Шапка / шарф / сумка',
  p: 'Брюки',
  o: 'Обувь',
}
export const SLOTS = ['hat', 'glasses', 'facial', 'top', 'outer', 'neck', 'bag', 'shoes']
/** The rig's own parts, where nothing was chosen. */
export const SLOT_DEFAULTS: Record<string, string> = {
  head: 'core:chibi_head',
  hat: 'none',
  glasses: 'none',
  facial: 'none',
  top: 'core:chibi_top',
  outer: 'none',
  neck: 'none',
  bag: 'core:chibi_backpack',
  armL: 'core:chibi_arm',
  armR: 'core:chibi_arm',
  shoeL: 'core:chibi_shoes',
  shoeR: 'core:chibi_shoes',
}
export const FACE_GROUPS = ['eyes', 'gap', 'brows', 'blush', 'mouth']
/** What a face looks like when the character hasn't chosen (the head's own style). */
export const FACE_DEFAULTS: FaceStyle = { eyeSize: 0.8, lids: 0, eyeGap: 1.5, brows: true, blush: '#ff98ad', mouthWide: 1 }

/** Which garment of `clothing` a dyed channel colours too. */
export const GARMENTS: ReadonlyArray<{ channel: string; parts: readonly string[] }> = [
  { channel: 't', parts: ['top'] },
  { channel: 'u', parts: ['outer'] },
  { channel: 'p', parts: ['legL', 'legR'] },
  { channel: 'o', parts: ['shoeL', 'shoeR'] },
  { channel: 'a', parts: ['bag'] },
  { channel: 'a', parts: ['neck'] },
  { channel: 'a', parts: ['hat'] },
  { channel: 'a', parts: ['glasses'] },
]

/** What a picture of a choice shows of the character. */
export type Shot = 'face' | 'features' | 'bust' | 'whole' | 'legs' | 'back'

/** A list on a page: a slot of the rig, a group of the face, or a colour shown on the character. */
interface Rack {
  slot?: string
  group?: string
  tint?: string
  of: Shot
  /** Its own name, when there are several on the page. */
  name?: string
}
export interface Section {
  id: string
  name: string
  racks: Rack[]
  /** The colour chosen under it. */
  color?: string
  /** What of the clothes can be woven and finished another way. */
  fabric?: readonly string[]
}

export type Page = 'me' | 'hair' | 'face' | 'clothes'
export const PAGES: ReadonlyArray<{ id: Page; name: string; sections: Section[] }> = [
  { id: 'me', name: 'Облик', sections: [] },
  {
    id: 'hair',
    name: 'Причёска',
    sections: [
      { id: 'head', name: 'Стрижка', racks: [{ slot: 'head', of: 'face' }], color: 'h' },
      { id: 'hat', name: 'Головной убор', racks: [{ slot: 'hat', of: 'face' }], color: 'a', fabric: ['hat'] },
      { id: 'facial', name: 'Усы и борода', racks: [{ slot: 'facial', of: 'face' }], color: 'h' },
    ],
  },
  {
    id: 'face',
    name: 'Лицо',
    sections: [
      {
        id: 'eyes',
        name: 'Глаза',
        racks: [
          { group: 'eyes', of: 'features' },
          { group: 'gap', of: 'features', name: 'Посадка глаз' },
        ],
        color: 'e',
      },
      {
        id: 'features',
        name: 'Черты',
        racks: [
          { group: 'mouth', of: 'features', name: 'Улыбка' },
          { group: 'brows', of: 'features', name: 'Брови' },
          { group: 'blush', of: 'features', name: 'Румянец' },
        ],
      },
      { id: 'glasses', name: 'Очки', racks: [{ slot: 'glasses', of: 'face' }], color: 'a', fabric: ['glasses'] },
      { id: 'skin', name: 'Кожа', racks: [{ tint: 's', of: 'face' }] },
    ],
  },
  {
    id: 'clothes',
    name: 'Одежда',
    sections: [
      { id: 'top', name: 'Верх', racks: [{ slot: 'top', of: 'bust' }], color: 't', fabric: ['top'] },
      { id: 'outer', name: 'Пальто', racks: [{ slot: 'outer', of: 'bust' }], color: 'u', fabric: ['outer'] },
      { id: 'neck', name: 'Шарф', racks: [{ slot: 'neck', of: 'bust' }], color: 'a', fabric: ['neck'] },
      { id: 'bag', name: 'Сумка', racks: [{ slot: 'bag', of: 'back' }], color: 'a', fabric: ['bag'] },
      { id: 'legs', name: 'Брюки', racks: [{ tint: 'p', of: 'legs' }], fabric: ['legL', 'legR'] },
      { id: 'shoes', name: 'Обувь', racks: [{ slot: 'shoes', of: 'legs' }], color: 'o', fabric: ['shoeL', 'shoeR'] },
    ],
  },
]
