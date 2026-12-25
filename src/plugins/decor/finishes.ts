/**
 * Furniture painted part by part: a piece lists its parts (a zone of the model and the kind of finish it takes),
 * and every combination of finishes is a variant of it. Pure: pieces and finishes in, variants out.
 */
import { phrase, t, type RegistryEntry } from '@sdk'
import type { PieceDef, Variant } from './index'

/** What a part can be made of (content/decor/decor.finishes.json5). */
export interface FinishDef extends RegistryEntry {
  kind: 'wood' | 'cloth' | 'metal'
  name: string
  color: string
  /** As in the model's picture, not painted. */
  own?: boolean
  order?: number
}

export interface PartDef {
  zone: 'a' | 'b' | 'c'
  kind: FinishDef['kind']
  /** Key of its name («Каркас»). */
  label: string
  /** The part one sees first: swatches and parcels take its colour. */
  main?: boolean
}

/** A finish within its kind: decor:wood_walnut → walnut. */
export const finishShort = (f: FinishDef): string => {
  const name = f.id.split(':').pop()!
  return name.startsWith(`${f.kind}_`) ? name.slice(f.kind.length + 1) : name
}
export const finishKey = (f: FinishDef): string => `dc.${f.kind}.${finishShort(f)}`

/** A text by its key, or what the content calls it (mods have no keys). */
const named = (key: string, name: string): string => {
  const s = t(key)
  return s === key ? t(name) : s
}
export const finishName = (f: FinishDef): string => named(finishKey(f), f.name)
export const pieceName = (p: PieceDef): string => (p.parts ? named(`dc.${p.id}`, p.name) : p.name)

/** The finishes one part can have, in order. */
export function finishesFor(part: PartDef, finishes: readonly FinishDef[]): FinishDef[] {
  return finishes.filter((f) => f.kind === part.kind).sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
}

/** The same colour a little darker. */
function shade(hex: string): string {
  const n = parseInt(hex.slice(1), 16)
  const dim = (shift: number) =>
    Math.round(((n >> shift) & 255) * 0.88)
      .toString(16)
      .padStart(2, '0')
  return `#${dim(16)}${dim(8)}${dim(0)}`
}

const sameChoice = (parts: readonly PartDef[], a: Record<string, string>, b: Record<string, string>) => parts.every((p) => a[p.zone] === b[p.zone])

/** The variant with its colours and name worked out of what its parts are made of. */
function finished(v: Variant, parts: readonly PartDef[], finishes: readonly FinishDef[]): Variant {
  const palette: Record<string, string> = {}
  const made: FinishDef[] = []
  for (const part of parts) {
    const f = finishes.find((x) => x.kind === part.kind && finishShort(x) === v.choice?.[part.zone])
    if (!f) continue
    palette[part.zone] = f.own ? 'own' : f.color
    if (part.main) {
      palette.p = f.color
      palette.P = shade(f.color)
    }
    if (!made.includes(f)) made.push(f)
  }
  return { ...v, name: v.name || phrase(() => made.map(finishName).join(' · ')), palette: { ...palette, ...v.palette } }
}

/** All variants of a piece: those it lists, then every other combination of finishes (`combo`). */
export function expandVariants(piece: PieceDef, finishes: readonly FinishDef[]): Variant[] {
  const parts = piece.parts
  if (!parts?.length) return piece.variants
  const out = piece.variants.map((v) => (v.choice ? finished(v, parts, finishes) : v))
  const ids = new Set(out.map((v) => v.id))
  let choices: Array<Record<string, string>> = [{}]
  for (const part of parts) choices = choices.flatMap((c) => finishesFor(part, finishes).map((f) => ({ ...c, [part.zone]: finishShort(f) })))
  for (const choice of choices) {
    const id = parts.map((p) => choice[p.zone]).join('_')
    if (ids.has(id) || piece.variants.some((v) => v.choice && sameChoice(parts, v.choice, choice))) continue
    ids.add(id)
    out.push(finished({ id, name: '', palette: {}, choice, combo: true }, parts, finishes))
  }
  return out
}

/** The variant whose parts are made of these (short names by zone). */
export function variantWith(piece: PieceDef, choice: Record<string, string>): Variant | undefined {
  const parts = piece.parts
  return parts && piece.variants.find((v) => v.choice && sameChoice(parts, v.choice, choice))
}

/** One thing to choose about a piece: a part's finish, or its colour (no label) if it has no parts. */
export interface ChoiceRow {
  /** Key of the part's name; '' for the colour of the whole piece. */
  label: string
  options: Array<{ variant: string; name: string; color: string; active: boolean }>
}

/** What can be changed about a variant of a piece: each option is the variant it would become. */
export function choiceRows(piece: PieceDef, variantId: string, finishes: readonly FinishDef[]): ChoiceRow[] {
  const now = piece.variants.find((v) => v.id === variantId) ?? piece.variants[0]!
  if (!piece.parts || !now.choice) {
    const options = piece.variants.filter((v) => !v.combo).map((v) => ({ variant: v.id, name: v.name, color: v.palette.p ?? '#cccccc', active: v === now }))
    return [{ label: '', options }]
  }
  return piece.parts.map((part) => ({
    label: part.label,
    options: finishesFor(part, finishes).flatMap((f) => {
      const v = variantWith(piece, { ...now.choice, [part.zone]: finishShort(f) })
      return v ? [{ variant: v.id, name: finishName(f), color: f.color, active: v === now }] : []
    }),
  }))
}
