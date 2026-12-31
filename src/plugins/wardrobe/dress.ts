/** Dressing the character, without a screen: what a choice changes, whether it is on (somebody at random: `dice.ts`). */
import { WEAR, type Entity, type Finish, type WearSlot } from '@sdk'
import { placeOf, type Body, type Look, type Thing } from './options'
import type { Shot } from './pages'

export type Model = NonNullable<Entity['model']>

/** What becomes of what the character has; null: it goes. */
export interface Change {
  /** Another body: it comes as it was made, with nothing of what the one before had on. */
  skin?: string
  palette?: Record<string, string | null>
  clothing?: Record<string, Finish | null>
  wear?: Record<string, string | null>
}

const SLOTS = Object.keys(WEAR) as WearSlot[]

const same = (a?: string, b?: string) => a?.toLowerCase() === b?.toLowerCase()

/** What putting this on changes. */
export const changeOf = (o: Look | Thing): Change =>
  o.kind === 'look' ? { skin: o.skin } : { wear: { ...Object.fromEntries(placeOf(o.slot).map((slot) => [slot, null])), [o.slot]: o.model ?? null } }

const merged = <T>(old: Record<string, T> = {}, change: Record<string, T | null> = {}): Record<string, T> =>
  Object.fromEntries(Object.entries({ ...old, ...change }).filter((e): e is [string, T] => e[1] !== null))

/** The character with a change made to it (a new model; the one given stays). */
export function wear(model: Model, change: Change): Model {
  const { palette, clothing, wear: worn, parts: _parts, face: _face, ...body } = model
  const kept = change.skin ? {} : { palette, clothing, wear: worn }
  return {
    ...body,
    skin: change.skin ?? body.skin,
    palette: merged(kept.palette, change.palette),
    clothing: merged(kept.clothing, change.clothing),
    wear: merged(kept.wear, change.wear),
  }
}

/** Is it on them now? */
export function worn(model: Model, o: Look | Thing): boolean {
  if (o.kind === 'look') return o.skin === model.skin
  return o.model ? model.wear?.[o.slot] === o.model : !placeOf(o.slot).some((slot) => model.wear?.[slot])
}

/** Something that is dyed: a channel of the body, or a thing in a slot. */
export interface Dyed {
  /** The letter of the palette, and the name its cloth goes by. */
  color: string
  cloth: string
  /** Its own colour. */
  own: string
}
export const slotDyed = (slot: WearSlot, own: string): Dyed => ({ color: WEAR[slot].key, cloth: slot, own })

/** How it is finished now (nothing: as it was made). */
export function finishOf(model: Model, d: Dyed): Finish | undefined {
  const color = model.palette?.[d.color]
  return model.clothing?.[d.cloth] ?? (color ? { quality: 'normal', color } : undefined)
}

/** Finished another way. An ordinary cloth is only a colour, and its own colour is nothing at all: then it is as it was made. */
export function finish(d: Dyed, f?: Finish): Change {
  const plain = !f || (f.quality === 'normal' && !f.weave)
  return { palette: { [d.color]: !f || same(f.color, d.own) ? null : f.color }, clothing: { [d.cloth]: plain ? null : f } }
}

/** …without what this body has no place for (it was put on when it had: nobody sees it, and nothing takes it off). */
export function fitted(model: Model, body: Body): Model {
  const gone = SLOTS.filter((slot) => !body.slots.includes(slot))
  const none = (keys: readonly string[]) => Object.fromEntries(keys.map((key) => [key, null]))
  return wear(model, { palette: none(gone.map((slot) => WEAR[slot].key)), clothing: none(gone), wear: none(gone) })
}

/** The character for a picture that shows `of` them: what is not in it is left out, so that it is not drawn again when that changes. */
export function pictured(model: Model, of: Shot): Model {
  const off = SLOTS.filter((slot) => !model.wear?.[slot])
  const out: Record<string, null> = Object.fromEntries(off.map((slot) => [slot, null]))
  const palette: Record<string, null> = Object.fromEntries(off.map((slot) => [WEAR[slot].key, null]))
  // (the shoes are in the whole picture alone)
  if (of !== 'whole') palette.o = out.o = null
  return wear(model, { palette, clothing: out })
}
