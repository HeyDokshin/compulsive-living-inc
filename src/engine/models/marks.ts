/**
 * Marks on a head: where its cheeks are is known from its eyes and mouth, so the same heart (`markDefs.ts`) finds
 * the cheek of a boy and of a bear. They go into the picture of the head once, with its dyes (`render/markBake.ts`). Pure.
 */
import { Dye as DyeColor } from '../items/finish'
import { faceAllows, ownBrows } from './build'
import type { ModelDef } from './defs'
import { tileOf, type MarkDef } from './markDefs'
import { dyed, dyeSpot, hexOf, rgbOf, type DyeRule, type Rgb } from './skinDye'

type Skinned = NonNullable<ModelDef['skinned']>

/** A mark as an entity's `model` has it: another colour or strength (0…1) than its own. */
export interface MarkSpec {
  id: string
  color?: string
  strength?: number
  /** Of one that lies on a single cheek: which (its own left, if it does not say). */
  side?: 'left' | 'right' | 'both'
}

/** A mark on one head, ready to be drawn. */
export interface LaidMark {
  id: string
  /** `MARK_TILE`² distances to its edge (`tileOf`), and what the ends of a byte mean (the file's units). */
  tile: Uint8Array
  reach: number
  /** The middle and half the sides of its box (the file's units; half the width is less than 0 where it is turned round), and the x it is turned round at for both cheeks. */
  at: readonly [number, number]
  half: readonly [number, number]
  about: number | null
  soft: number
  /** 'skin': of what it lies on (`bareColors`). */
  color: Rgb | 'skin'
  strength: number
  /** So far it is from the lightness of what it lies on (`standOut`). */
  stands: number
}

/** More than this are not drawn on one face; with what covers its own brows. */
export const MOST_MARKS = 8
export const MOST_LAID = MOST_MARKS + 1
/** The cheeks: so far up from the mouth to the eyes, and to the side (shares of an eye's distance, and of the mouth's width: a wide muzzle has them further out). */
const CHEEK = { up: 0.36, aside: 0.68, mouth: 1.65 } as const
/** The mouth of a face that says nothing of one is so far under its eyes. */
const MOUTH = 1

/** Where things are on a face, in the file's units: its middle, what counts as 1, and the cheek on its own left. Null: nobody has said where its eyes are. */
export function faceOf({ eyes, mouth }: Skinned): { middle: number; unit: number; cheek: readonly [number, number] } | null {
  if (!eyes) return null
  const middle = (eyes.left[0] + eyes.right[0]) / 2
  const unit = Math.abs(eyes.left[0] - eyes.right[0]) / 2
  const high = (eyes.left[1] + eyes.right[1]) / 2
  const low = mouth?.at[1] ?? high - unit * MOUTH
  return {
    middle,
    unit,
    cheek: eyes.cheek ?? [middle + unit * CHEEK.aside + (mouth?.wide ?? unit / 2) * CHEEK.mouth, low + (high - low) * CHEEK.up],
  }
}

/** What each surface of a model is where a mark takes the colour of the skin (skin and fur as they are dyed, but no blush), null: no mark lies on it. */
export function bareColors(def: Skinned, rules: readonly DyeRule[]): Array<Rgb | null> {
  const all = def.surfaces ?? []
  const skin = all.find((s) => s.is === 'skin')
  return all.map((s) => {
    if (s.is !== 'skin' && s.is !== 'fur') return null
    const own = s.is === 'skin' ? skin! : s
    const rule = rules.find((r) => r.channel === own.dye)
    return rule ? dyed(rgbOf(own.color), rule.ref, rule.to) : rgbOf(own.color)
  })
}

/** Brows in fur are so much darker than it, or nobody would see them. */
const DARK = 0.4

/** The colour of the hair, or a dark one of the fur, dyed: brows are of it if nobody named another. */
export function hairOf(def: Skinned, rules: readonly DyeRule[]): string {
  const all = def.surfaces ?? []
  const hair = all.find((s) => s.is === 'hair') ?? all.find((s) => s.is === 'fur')
  if (!hair) return '#5a3a28'
  const rule = rules.find((r) => r.channel === hair.dye)
  const [r, g, b] = rule ? dyed(rgbOf(hair.color), rule.ref, rule.to) : rgbOf(hair.color)
  const much = hair.is === 'fur' ? DARK : 1
  return hexOf([r * much, g * much, b * much])
}

/** Darker than this no mark gets to stand out: it is lighter than what it lies on then, by no more than `by`, up to `most`. */
export const LIGHTER = { from: 0.2, by: 0.32, most: 0.93 } as const
/** The lightness (OKLab) of a mark of lightness `own` on something of lightness `under`, for it to be told from it (`MarkDef.stands`). */
export function standOut(own: number, under: number, stands: number): number {
  if (Math.abs(own - under) >= stands) return own
  return under - stands >= LIGHTER.from ? under - stands : Math.min(LIGHTER.most, under + Math.min(stands, LIGHTER.by))
}

const share = (v: unknown, or: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : or)

/** The marks of a list that there are, laid on the face of `def`. */
function layMarks(def: Skinned, list: readonly MarkSpec[], get: (id: string) => MarkDef | undefined): LaidMark[] {
  const face = faceOf(def)
  if (!face) return []
  const { pale } = faceAllows(def)
  return list.flatMap(({ id, color, strength, side }): LaidMark[] => {
    const mark = get(id)
    const much = share(strength, mark?.strength ?? 0)
    if (!mark || much === 0) return []
    const tile = tileOf(mark)
    const at = ([0, 1] as const).map((k) => face.cheek[k] + (mark.at[k] + tile.middle[k]) * face.unit) as [number, number]
    const own = DyeColor.safeParse(color).success ? color! : mark.color
    if (own === 'skin' && !pale) return []
    const right = mark.on === 'cheek' && side === 'right'
    if (right) at[0] = 2 * face.middle - at[0]
    return [
      {
        id,
        tile: tile.pixels,
        reach: tile.reach * face.unit,
        at,
        half: [tile.half[0] * face.unit * (right ? -1 : 1), tile.half[1] * face.unit],
        about: mark.on === 'cheeks' || side === 'both' ? face.middle : null,
        soft: mark.soft * face.unit,
        color: own === 'skin' ? own : rgbOf(own),
        strength: much,
        // (a colour somebody named is that colour)
        stands: own === mark.color ? mark.stands : 0,
      },
    ]
  })
}

/** So far the brow of a picture is covered: shares of the eye's width and of `brow.high`, and its edge (the file's units). */
const COVERED = { wide: 2.2, high: 0.72, soft: 0.02 } as const
const PATCH: Pick<MarkDef, 'shape' | 'soft'> = { shape: [{ dot: [0, 0], r: [1, 1], turn: 0 }], soft: 0.35 }

/** What is round them over the brows of a picture, for one who has brows of their own (`ownBrows`): they are not to have both. */
function coverBrows(def: Skinned, rules: readonly DyeRule[]): LaidMark[] {
  const { eyes } = def
  const face = faceOf(def)
  const under = eyes?.brow.under
  if (!eyes || !face || !under) return []
  const at = [eyes.left[0], (eyes.left[1] + eyes.right[1]) / 2 + eyes.brow.over] as const
  const tile = tileOf(PATCH)
  const half = [eyes.size[0] * COVERED.wide * tile.half[0], eyes.brow.high * COVERED.high * tile.half[1]] as const
  const color = dyeSpot(def, rules, rgbOf(under), ...at, eyes.front)
  return [{ id: 'brows', tile: tile.pixels, reach: COVERED.soft, at, half, about: face.middle, soft: COVERED.soft, color, strength: 1, stands: 0 }]
}

/** All that is drawn into the picture of a head dyed by `rules`: over its own brows, if one has others, and the marks. */
export const marksOn = (
  def: Skinned,
  { marks = [], face }: { marks?: readonly MarkSpec[]; face?: Record<string, unknown> },
  get: (id: string) => MarkDef | undefined,
  rules: readonly DyeRule[] = [],
): LaidMark[] => [...(ownBrows(def, face) ? coverBrows(def, rules) : []), ...layMarks(def, marks, get).slice(0, MOST_MARKS)]

/** The name of what is drawn on a face: the same for those whose marks are the same. */
export const markKey = (marks: readonly LaidMark[]): string =>
  marks
    .map(({ id, color, strength, stands, at, about }) =>
      [id, color === 'skin' ? color : hexOf(color), strength.toFixed(3), stands, about === null ? at[0].toFixed(3) : 'both'].join('/'),
    )
    .join(' ')
