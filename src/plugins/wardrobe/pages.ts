/**
 * How the atelier's window is laid out: its pages and their sections. A section says by its `kind` what is chosen in it;
 * `editor.tsx` has a component for each kind (`pages/`). A new choice is a section here, and a component if its kind is new.
 */
import type { WearSlot } from '@sdk'
import { ofFace } from './dress'
import { placeOf, type Body, type Kind } from './options'

/** What of a character the dice can be told to leave alone: each is a page of its own. */
export const PARTS = ['face', 'clothes', 'things'] as const
export type Part = (typeof PARTS)[number]
export type Page = 'me' | Part | 'kept' | 'try'

/** What a picture of a choice shows of the character. */
export type Shot = 'face' | 'bust' | 'whole' | 'back'

export type Section = {
  id: string
  name: string
  /** The camera looks at the head. */
  near?: boolean
} &
  /** Whose head is on, whose clothes; the colours of the face; the outfits kept, the code of one; trying on. */
  /** The ready-made characters. */
  (
    | { kind: 'looks'; of: Kind }
    | { kind: 'heads' | 'cuts' | 'colors' | 'kept' | 'code' | 'try' }
    /** A channel of the clothes in another colour or cloth. */
    | { kind: 'cloth'; channel: string }
    /** A patch sewn on them. */
    | { kind: 'patch' }
    /** What is put on in these slots; `hard`: it is not of cloth and has no weave. */
    | { kind: 'things'; slots: readonly WearSlot[]; of: Shot; hard?: boolean }
  )
export type SectionOf<K extends Section['kind']> = Extract<Section, { kind: K }>

export const PAGES: ReadonlyArray<{ id: Page; name: string; sections: readonly Section[] }> = [
  {
    id: 'me',
    name: 'Облик',
    sections: [
      { id: 'people', name: 'Люди', kind: 'looks', of: 'people' },
      { id: 'animals', name: 'Звери', kind: 'looks', of: 'animals' },
    ],
  },
  {
    id: 'face',
    name: 'Лицо',
    sections: [
      { id: 'head', name: 'Голова', kind: 'heads', near: true },
      { id: 'colors', name: 'Цвет', kind: 'colors', near: true },
    ],
  },
  {
    id: 'clothes',
    name: 'Одежда',
    sections: [
      { id: 'cut', name: 'Наряд', kind: 'cuts' },
      { id: 'top', name: 'Рубашка', kind: 'cloth', channel: 't' },
      { id: 'outer', name: 'Верх', kind: 'cloth', channel: 'u' },
      { id: 'legs', name: 'Брюки', kind: 'cloth', channel: 'p' },
      { id: 'shoes', name: 'Обувь', kind: 'cloth', channel: 'o' },
      { id: 'own', name: 'Аксессуар', kind: 'cloth', channel: 'a' },
      { id: 'patch', name: 'Нашивка', kind: 'patch' },
    ],
  },
  {
    id: 'things',
    name: 'Вещи',
    sections: [
      { id: 'hat', name: 'Головной убор', kind: 'things', slots: placeOf('hat'), of: 'face', near: true },
      { id: 'glasses', name: 'Очки', kind: 'things', slots: placeOf('glasses'), of: 'face', hard: true, near: true },
      { id: 'ears', name: 'У ушей', kind: 'things', slots: placeOf('ears'), of: 'face', hard: true, near: true },
      { id: 'neck', name: 'На шее', kind: 'things', slots: placeOf('neck'), of: 'bust' },
      { id: 'bag', name: 'За спиной', kind: 'things', slots: placeOf('bag'), of: 'back' },
    ],
  },
  {
    id: 'kept',
    name: 'Образы',
    sections: [
      { id: 'kept', name: 'Сохранённые', kind: 'kept' },
      { id: 'code', name: 'Код образа', kind: 'code' },
    ],
  },
  { id: 'try', name: 'Примерка', sections: [{ id: 'try', name: 'Примерка', kind: 'try' }] },
]

/** Is there anything on this body for the section to change? (Fur is no cloth.) */
function fits(s: Section, body: Body): boolean {
  if (s.kind === 'cloth') return s.channel in body.colors && !ofFace(s.channel, body)
  if (s.kind === 'things') return s.slots.some((slot) => body.slots.includes(slot))
  return s.kind !== 'patch' || body.patches.length > 0
}

/** What of a page this body has, by the names it has there. */
export const sectionsOf = (page: Page, body: Body): Section[] =>
  PAGES.find((p) => p.id === page)!.sections.flatMap((s) => (fits(s, body) ? [s.kind === 'cloth' ? { ...s, name: body.names[s.channel] ?? s.name } : s] : []))

/** Whose page a channel of the body is on. */
export const partOf = (channel: string, body: Pick<Body, 'fur'>): Part => (ofFace(channel, body) ? 'face' : 'clothes')
