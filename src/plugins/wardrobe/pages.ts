/**
 * How the atelier's window is laid out: its pages and their sections. A section says by its `kind` what is chosen in it;
 * `editor.tsx` has a component for each kind (`pages/`). A new choice is a section here, and a component if its kind is new.
 */
import type { WearSlot } from '@sdk'
import { placeOf, type Body } from './options'

/** What of a character the dice can be told to leave alone: each is a page of its own. */
export const PARTS = ['me', 'face', 'clothes', 'things'] as const
export type Part = (typeof PARTS)[number]
export type Page = Part | 'kept' | 'try'

/** What a picture of a choice shows of the character. */
export type Shot = 'face' | 'bust' | 'whole' | 'back'

export type Section = {
  id: string
  name: string
  /** The camera looks at the head. */
  near?: boolean
} & (
  | { kind: 'bodies' | 'kept' | 'code' | 'try' }
  /** A channel of the body in another colour. */
  | { kind: 'color'; channel: string }
  /** …or in another cloth. */
  | { kind: 'cloth'; channel: string }
  /** What is put on in these slots; `hard`: it is not of cloth and has no weave. */
  | { kind: 'things'; slots: readonly WearSlot[]; of: Shot; hard?: boolean }
)
export type SectionOf<K extends Section['kind']> = Extract<Section, { kind: K }>

/** `together`: its sections stand under one another, not one at a time. */
export const PAGES: ReadonlyArray<{ id: Page; name: string; sections: readonly Section[]; together?: boolean }> = [
  { id: 'me', name: 'Облик', sections: [{ id: 'body', name: 'Готовые образы', kind: 'bodies' }] },
  {
    id: 'face',
    name: 'Лицо',
    together: true,
    sections: [
      { id: 'hair', name: 'Волосы', kind: 'color', channel: 'h', near: true },
      { id: 'skin', name: 'Кожа', kind: 'color', channel: 's', near: true },
      { id: 'eyes', name: 'Глаза', kind: 'color', channel: 'e', near: true },
    ],
  },
  {
    id: 'clothes',
    name: 'Одежда',
    sections: [
      { id: 'top', name: 'Рубашка', kind: 'cloth', channel: 't' },
      { id: 'outer', name: 'Верх', kind: 'cloth', channel: 'u' },
      { id: 'legs', name: 'Брюки', kind: 'cloth', channel: 'p' },
      { id: 'shoes', name: 'Обувь', kind: 'cloth', channel: 'o' },
      { id: 'own', name: 'Аксессуар', kind: 'cloth', channel: 'a' },
    ],
  },
  {
    id: 'things',
    name: 'Вещи',
    sections: [
      { id: 'hat', name: 'Головной убор', kind: 'things', slots: placeOf('hat'), of: 'face', near: true },
      { id: 'glasses', name: 'Очки', kind: 'things', slots: placeOf('glasses'), of: 'face', hard: true, near: true },
      { id: 'neck', name: 'На шее', kind: 'things', slots: placeOf('neck'), of: 'bust' },
      { id: 'bag', name: 'Сумка', kind: 'things', slots: placeOf('bag'), of: 'back' },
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

/** Is there anything on this body for the section to change? */
const fits = (s: Section, body: Body): boolean =>
  'channel' in s ? s.channel in body.colors : s.kind === 'things' ? s.slots.some((slot) => body.slots.includes(slot)) : true

/** What of a page this body has. */
export const sectionsOf = (page: Page, body: Body): Section[] => PAGES.find((p) => p.id === page)!.sections.filter((s) => fits(s, body))

const FACE = PAGES.find((p) => p.id === 'face')!.sections.flatMap((s) => ('channel' in s ? [s.channel] : []))
/** Whose page a channel of the body is on. */
export const partOf = (channel: string): Part => (FACE.includes(channel) ? 'face' : 'clothes')
