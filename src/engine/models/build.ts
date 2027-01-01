/**
 * What an entity's `model` says of its own body and face, held within the limits of the engine's config: a hand that no
 * longer reaches round its tool or eyes that run into each other are nobody's wish. 1 is as the character's model is made.
 */
import { z } from 'zod'
import { Dye as DyeColor } from '../items/finish'
import type { ModelDef } from './defs'
import type { Template } from './skinnedTypes'

type Skinned = NonNullable<ModelDef['skinned']>

const span = (label: string, least: number, most: number, from: number, to: number) => {
  const end = (name: string, by: number) =>
    z
      .number()
      .min(from)
      .max(to)
      .default(by)
      .meta({ label: `${label}, ${name}`, step: 0.01 })
  return z.object({ least: end('least', least), most: end('most', most) }).prefault({})
}
/** How far one's own build and face go from the model's (`render.characters.build` of the engine config). */
export const BuildLimitsSchema = z.object({
  height: span('height', 0.88, 1.12, 0.5, 2),
  head: span('head', 0.92, 1.07, 0.5, 2),
  girth: span('girth', 0.88, 1.15, 0.5, 2),
  /** The eyes the game draws, and the brows: how thick, how round, and how far their inner ends are down (+) or up. */
  eyes: span('eyes', 0.85, 1.2, 0.5, 2),
  browThick: span('brows, thick', 0.5, 1.8, 0.1, 3),
  browArch: span('brows, arch', 0, 2, 0, 3),
  browTilt: span('brows, tilt', -1, 1, -2, 2),
})
export type BuildLimits = z.infer<typeof BuildLimitsSchema>

/** The limits of one model: `skinned.girth` where a body cannot go as far as others. */
export const limitsOf = ({ girth }: Skinned, limits: BuildLimits): BuildLimits =>
  girth ? { ...limits, girth: { least: Math.max(limits.girth.least, girth.least), most: Math.min(limits.girth.most, girth.most) } } : limits

/** What of an entity's `model` says how it is built. */
export interface BuildSpec {
  scale?: number
  build?: { height?: number; head?: number; girth?: number }
  face?: Record<string, unknown>
}
export interface Build {
  /** So many times as tall, all of it, and what of that is `build.height`; so many times as large a head; so much stouter. */
  size: number
  height: number
  head: number
  girth: number
}

/** Lashes there may be to an eye (the material draws no more). */
export const MOST_LASHES = 4

/** A number of a save, held within its limits; anything else: as it is made. */
const held = (v: unknown, { least, most }: { least: number; most: number }, made: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(most, Math.max(least, v)) : made

export function buildOf({ scale, build }: BuildSpec, limits: BuildLimits): Build {
  const height = held(build?.height, limits.height, 1)
  return {
    size: (scale ?? 1) * height,
    height,
    head: held(build?.head, limits.head, 1),
    // (one shape for all who are nearly as stout)
    girth: Math.round(held(build?.girth, limits.girth, 1) * 100) / 100,
  }
}

/** The same character so many times as tall: its steps are as much longer. `height`: so much of it by its own `build` (it still sits on the same seat). */
export const sized = (t: Template, { size, height }: Pick<Build, 'size' | 'height'>): Template =>
  size === 1
    ? t
    : { ...t, height, walkSteps: { ...t.walkSteps, stride: t.walkSteps.stride * size }, runSteps: { ...t.runSteps, stride: t.runSteps.stride * size } }

const BROWS = ['browThick', 'browArch', 'browTilt'] as const
const browColor = (face: BuildSpec['face']): string | undefined => DyeColor.safeParse(face?.browColor).data
/** Does an entity say anything of its brows, and can they be others than its model's? Then the game draws them. */
export const ownBrows = (def: Skinned, face: BuildSpec['face']): boolean =>
  faceAllows(def).brows && (!!browColor(face) || BROWS.some((k) => typeof face?.[k] === 'number'))

/** What of a model's face can be another on one entity than on the next: `eyes` (their size), `lashes`, `brows` of `model.face`, `marks`, and `pale`: those that take the blush of the picture away. */
export interface FaceAllows {
  eyes: boolean
  lashes: boolean
  brows: boolean
  marks: boolean
  pale: boolean
}
export function faceAllows({ eyes, surfaces }: Skinned): FaceAllows {
  if (!eyes) return { eyes: false, lashes: false, brows: false, marks: false, pale: false }
  const bare = !surfaces?.some((s) => s.is === 'fur')
  const { color, under, own = !!color || !!under } = eyes.brow
  return { eyes: eyes.drawn, lashes: true, brows: own, marks: true, pale: eyes.pale ?? bare }
}

/**
 * The model's face with what the entity says of its own: `eyes` (times their size, of those the game draws), `lashes` (so many
 * to an eye), `browThick`, `browArch` (times), `browTilt`, `browColor`. `hair`: the colour of brows nobody named one for.
 */
export function ownFace(def: Skinned, face: BuildSpec['face'], limits: BuildLimits, hair: string): Skinned {
  const { eyes } = def
  if (!eyes || !face) return def
  const larger = eyes.drawn ? held(face.eyes, limits.eyes, 1) : 1
  const { brow } = eyes
  return {
    ...def,
    eyes: {
      ...eyes,
      size: [eyes.size[0] * larger, eyes.size[1] * larger],
      lashes: Math.round(held(face.lashes, { least: 0, most: MOST_LASHES }, eyes.lashes)),
      brow: {
        ...brow,
        // (larger eyes do not grow into their brows)
        over: brow.over + eyes.size[1] * (larger - 1),
        ...(ownBrows(def, face)
          ? {
              color: browColor(face) ?? brow.color ?? hair,
              thick: held(face.browThick, limits.browThick, 1),
              arch: held(face.browArch, limits.browArch, 1),
              tilt: held(face.browTilt, limits.browTilt, 0),
            }
          : {}),
      },
    },
  }
}
