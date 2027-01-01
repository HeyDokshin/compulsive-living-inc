/** Dressing the character, without a screen: what a choice changes, whether it is on (somebody at random: `dice.ts`). */
import { WEAR, type Cloth, type Entity, type Patch, type WearSlot } from '@sdk'
import { placeOf, type Body, type Look, type Stock, type Thing } from './options'
import { browOf, ownOf, type BUILD, type Mark } from './own'
import type { Shot } from './pages'

export type Model = NonNullable<Entity['model']>

/** What becomes of what the character has; null: it goes. */
export interface Change {
  /** Another body, or the same anew: nothing of what was on before is left but what comes with it. */
  skin?: string
  /** …and whose head is on it (none: its own). */
  head?: string
  palette?: Record<string, string | null>
  clothing?: Record<string, Cloth | null>
  wear?: Record<string, string | null>
  build?: { [K in (typeof BUILD)[number]]?: number | null }
  face?: Record<string, string | number | boolean | null>
  /** All that is drawn on the face. */
  marks?: readonly Mark[]
}

const SLOTS = Object.keys(WEAR) as WearSlot[]

const same = (a?: string, b?: string) => a?.toLowerCase() === b?.toLowerCase()
/** The body of a model, as `Stock.bodyOf` takes it. */
export const bodyIn = (stock: Stock, { ref = '', head }: Pick<Model, 'ref' | 'head'>): Body => stock.bodyOf(ref, head)

/** The dyes one comes in, where they are not the colours of the file. */
const readyIn = ({ ready, colors }: Body): Record<string, string> => Object.fromEntries(Object.entries(ready).filter(([c, color]) => !same(color, colors[c])))
/** All as it was made: this body and head in their own colours, with nothing put on. */
export const made = (stock: Stock, { ref: skin = '', head }: Pick<Model, 'ref' | 'head'>): Change => ({
  skin,
  head,
  palette: readyIn(stock.bodyOf(skin, head)),
})

/** What putting this on changes. */
export const changeOf = (o: Look | Thing, stock: Stock): Change =>
  o.kind === 'look' ? made(stock, { ref: o.skin }) : { wear: { ...Object.fromEntries(placeOf(o.slot).map((slot) => [slot, null])), [o.slot]: o.model ?? null } }

/**
 * The same character with another head, or in the clothes of another body. A head the body does not take gives way to the
 * body's own. What the old and the new one have of the same body stays as it is; the hair, the skin and the eyes keep the
 * colours chosen for them; all else comes as it was made. Things and patches stay where there is a place for them; the
 * build, the brows and what is drawn on the face stay as far as they go there (`fitted`).
 */
export function remade(now: Model, to: { skin?: string; head?: string }, stock: Stock): Change {
  const skin = to.skin ?? now.ref ?? ''
  const asked = to.head ?? now.head ?? now.ref
  const head = asked && asked !== skin && stock.headsOf(skin).includes(asked) ? asked : undefined
  const [before, after] = [bodyIn(stock, now), stock.bodyOf(skin, head)]
  const palette = readyIn(after)
  const clothing: Record<string, Cloth> = {}
  for (const c of Object.keys(after.colors)) {
    const stays = before.from[c] === after.from[c]
    const color = now.palette?.[c]
    const cloth = now.clothing?.[c]
    const chosen = ofFace(c, after) && ofFace(c, before) && before.fur.has(c) === after.fur.has(c) && color && !same(color, before.ready[c])
    if (!stays && !chosen) continue
    if (color) palette[c] = color
    else delete palette[c]
    if (stays && cloth) clothing[c] = cloth
  }
  const things: Array<[letter: string, cloth: string]> = SLOTS.map((slot) => [WEAR[slot].key, slot])
  for (const [letter, slot] of things) {
    if (now.palette?.[letter]) palette[letter] = now.palette[letter]
    if (now.clothing?.[slot]) clothing[slot] = now.clothing[slot]
  }
  for (const patch of after.patches) if (now.clothing?.[patch]) clothing[patch] = now.clothing[patch]
  // (the game draws the brows of one head, and those of the next are of its picture)
  const brow = browOf(now)
  if (brow && 'b' in after.colors) palette.b = brow
  const face = { ...now.face, browColor: brow ?? null }
  return { skin, head, palette, clothing, wear: now.wear, build: now.build, face, marks: now.marks }
}

/** The hair, the brows, the skin, the eyes; of an animal, all its fur. */
export const ofFace = (channel: string, body: Pick<Body, 'fur'>): boolean => ['h', 'b', 's', 'e'].includes(channel) || body.fur.has(channel)

const merged = <T>(old: Record<string, T | undefined> = {}, change: Record<string, T | null | undefined> = {}): Record<string, T> =>
  Object.fromEntries(Object.entries({ ...old, ...change }).filter((e): e is [string, T] => e[1] !== null && e[1] !== undefined))

/** The character with a change made to it (a new model; the one given stays). */
export function wear(model: Model, change: Change): Model {
  const { palette, clothing, wear: worn, head: _head, build: ownBuild, face: ownFace, marks: ownMarks, ...body } = model
  const head = change.skin ? change.head : model.head
  const kept = change.skin ? {} : { palette, clothing, wear: worn, build: ownBuild, face: ownFace, marks: ownMarks }
  const build = merged(kept.build, change.build)
  const face = merged(kept.face, change.face)
  const marks = change.marks ?? kept.marks
  return {
    ...body,
    ref: change.skin ?? body.ref,
    ...(head ? { head } : {}),
    palette: merged(kept.palette, change.palette),
    clothing: merged(kept.clothing, change.clothing),
    wear: merged(kept.wear, change.wear),
    ...(Object.keys(build).length ? { build } : {}),
    ...(Object.keys(face).length ? { face } : {}),
    ...(marks?.length ? { marks: [...marks] } : {}),
  }
}

/** Is it on them now? */
export function worn(model: Model, o: Look | Thing): boolean {
  if (o.kind === 'look') return o.skin === model.ref && !model.head
  return o.model ? model.wear?.[o.slot] === o.model : !placeOf(o.slot).some((slot) => model.wear?.[slot])
}

/** Something that is dyed: a channel of the body, or a thing in a slot. */
export interface Dyed {
  /** The letter of the palette, and the name its cloth goes by. */
  color: string
  cloth: string
  /** Its own colour, and that of its file if that is another. */
  own: string
  file?: string
}
export const bodyDyed = (channel: string, { ready, colors }: Body): Dyed => ({ color: channel, cloth: channel, own: ready[channel]!, file: colors[channel]! })
export const slotDyed = (slot: WearSlot, own: string): Dyed => ({ color: WEAR[slot].key, cloth: slot, own })

/** How it is finished now (nothing: as it was made). */
export function finishOf(model: Model, d: Dyed): Cloth | undefined {
  const color = model.palette?.[d.color] ?? d.file ?? d.own
  return model.clothing?.[d.cloth] ?? (same(color, d.own) ? undefined : { quality: 'normal', color })
}

/** Finished another way. An ordinary cloth is only a colour, and that of the file is nothing at all. */
export function finish(d: Dyed, f?: Cloth): Change {
  const plain = !f || (f.quality === 'normal' && !f.weave)
  const color = f?.color ?? d.own
  return { palette: { [d.color]: same(color, d.file ?? d.own) ? null : color }, clothing: { [d.cloth]: plain ? null : f } }
}

/** A patch sewn on, another in its place; none: it comes off. */
export const sew = (patch: Patch, cloth?: Cloth): Change => ({ clothing: { [patch]: cloth ?? null } })

/** …without what this body has no place for (it was put on when it had: nobody sees it, and nothing takes it off), built and with a face as this one can be. */
export function fitted(model: Model, body: Body): Model {
  const gone = SLOTS.filter((slot) => !body.slots.includes(slot))
  const none = (keys: readonly string[]) => Object.fromEntries(keys.map((key) => [key, null]))
  const has = (key: string) =>
    key in body.colors || (body.patches as readonly string[]).includes(key) || SLOTS.some((slot) => slot === key || WEAR[slot].key === key)
  const strange = Object.keys({ ...model.palette, ...model.clothing }).filter((key) => !has(key))
  const { build: _build, face: _face, marks: _marks, ...rest } = model
  const fits = wear(rest, {
    palette: none([...strange, ...gone.map((slot) => WEAR[slot].key)]),
    clothing: none([...strange, ...gone, ...body.fur]),
    wear: none(gone),
  })
  return { ...fits, ...ownOf(model, body).own }
}

/** The character for a picture that shows `of` them: what is not in it is left out, so that it is not drawn again when that changes. */
export function pictured(model: Model, of: Shot): Model {
  const isFace = of === 'face' || of === 'features'
  const off = SLOTS.filter((slot) => !model.wear?.[slot])
  const out: Record<string, null> = Object.fromEntries(off.map((slot) => [slot, null]))
  const palette: Record<string, null> = Object.fromEntries(off.map((slot) => [WEAR[slot].key, null]))
  // (the shoes are in the whole picture alone, the trousers not in that of a face)
  if (of !== 'whole') palette.o = out.o = null
  if (isFace) palette.p = out.p = null
  if (isFace || of === 'back') out.chestPatch = null
  if (of !== 'back') out.backPatch = null
  // (a face is as large in its picture whoever it is on; nobody sees it from behind)
  const build = isFace ? { height: null, girth: null } : {}
  const unseen = of === 'back' ? { face: Object.fromEntries(Object.keys(model.face ?? {}).map((key) => [key, null])), marks: [] } : {}
  return wear(model, { palette, clothing: out, build, ...unseen })
}
