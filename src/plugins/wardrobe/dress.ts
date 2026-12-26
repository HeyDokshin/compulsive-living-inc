/** Dressing the character, without a screen: what a choice changes, whether it is on, a look at random. */
import type { Entity, Finish } from '@sdk'
import { CHANNELS, FACE_DEFAULTS, FACE_GROUPS, GARMENTS, SLOT_DEFAULTS, SLOTS, type FaceStyle, type WardrobeOption } from './options'

export type Model = NonNullable<Entity['model']>

export interface Change {
  palette?: Record<string, string>
  parts?: Record<string, string>
  face?: FaceStyle
  clothing?: Record<string, Finish>
  skin?: string
}

const same = (a: unknown, b: unknown) => (typeof a === 'string' && typeof b === 'string' ? a.toLowerCase() === b.toLowerCase() : a === b)

/** What putting this on changes. */
export function changeOf(o: WardrobeOption): Change {
  if (o.kind === 'look') return { palette: o.palette, parts: o.parts, face: { ...FACE_DEFAULTS, ...o.face }, skin: o.skin ?? '' }
  if (o.kind === 'color') return { palette: { [o.channel!]: o.color! } }
  if (o.kind === 'face') return { face: o.style }
  return { parts: o.parts ?? { [o.part!]: o.model! } }
}

/** The character with a change made to it (a new model; the one given stays). */
export function wear(model: Model, change: Change): Model {
  const face = { ...model.face, ...change.face }
  // the drawn eyes follow the eye color
  if (change.palette?.e) face.eyeColor = change.palette.e
  const clothing = { ...(change.clothing ?? model.clothing) }
  for (const [channel, hex] of Object.entries(change.palette ?? {}))
    for (const g of GARMENTS) if (g.channel === channel) for (const part of g.parts) if (clothing[part]) clothing[part] = { ...clothing[part]!, color: hex }
  return {
    ...model,
    clothing,
    palette: { ...model.palette, ...change.palette },
    parts: { ...model.parts, ...change.parts },
    face,
    skin: change.skin ?? model.skin,
  }
}

/** A ready-made body has its hair, face and clothes in one piece: the same character put together from pieces, which can be changed one by one. */
export function pieces(model: Model, options: readonly WardrobeOption[]): Model {
  if (!model.skin) return model
  const look = options.find((o) => o.kind === 'look' && o.skin === model.skin)
  return wear(model, { ...(look && changeOf(look)), skin: '' })
}

/** Is it on them now? */
export function worn(model: Model, o: WardrobeOption): boolean {
  if (o.kind === 'look') return (o.skin ?? '') === (model.skin ?? '')
  const change = changeOf(o)
  return (
    Object.entries(change.parts ?? {}).every(([k, v]) => (model.parts?.[k] ?? SLOT_DEFAULTS[k] ?? 'none') === v) &&
    Object.entries(change.palette ?? {}).every(([k, v]) => same(model.palette?.[k], v)) &&
    Object.entries(change.face ?? {}).every(([k, v]) => same(model.face?.[k] ?? FACE_DEFAULTS[k], v))
  )
}

/** Somebody at random: a ready-made look, or hair, face, clothes and colours each by chance. */
export function anyone(options: readonly WardrobeOption[], random: () => number): Change {
  const pick = (fits: (o: WardrobeOption) => boolean) => {
    const list = options.filter(fits)
    return list[Math.floor(random() * list.length)]
  }
  const skin = pick((o) => o.kind === 'look')?.skin
  // a ready-made body is complete as it is
  if (skin) return { skin }
  const all = [
    pick((o) => o.kind === 'style' && o.part === 'head'),
    ...SLOTS.map((slot) => pick((o) => o.kind === 'style' && o.slot === slot)),
    ...Object.keys(CHANNELS).map((channel) => pick((o) => o.kind === 'color' && o.channel === channel)),
    ...FACE_GROUPS.map((group) => pick((o) => o.kind === 'face' && o.group === group)),
  ].flatMap((o) => (o ? [changeOf(o)] : []))
  return {
    skin: '',
    palette: Object.assign({}, ...all.map((c) => c.palette)) as Change['palette'],
    parts: Object.assign({}, ...all.map((c) => c.parts)) as Change['parts'],
    face: Object.assign({}, ...all.map((c) => c.face)) as Change['face'],
  }
}
