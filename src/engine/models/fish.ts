/**
 * Fish and other swimmers (pure, no three.js): a body with the outline of its species (`fishSkin.ts`), what is painted on it
 * (`fishPaint.ts`), fins of rays and thin skin (`fishFins.ts`), eyes; whiskers, arms and suckers are hulls and tubes as an
 * insect's are (`insect.ts`). It is one still mesh, its nose to +x; what draws it bends it as it swims (`@shared/fishStroke`).
 */
import { z } from 'zod'
import { buildFin, FinSchema } from './fishFins'
import { FishSheets, type FishGeometry } from './fishSheet'
import { EyeSchema, FishSkin, SkinSchema } from './fishSkin'
import { buildInsect, InsectSchema } from './insect'

export const FishSchema = z.object({
  /** Its size (voxels), fins and all. */
  size: z.tuple([z.number(), z.number(), z.number()]),
  body: SkinSchema,
  fins: z.array(FinSchema).default([]),
  eyes: z.array(EyeSchema).default([]),
  /** Round shapes besides (voxels, where the body's own points are): whiskers, arms, a head of its own. */
  hulls: InsectSchema.shape.hulls,
  tubes: InsectSchema.shape.tubes,
})
export type FishDef = z.infer<typeof FishSchema>

/** Build it, standing in the middle of the box round it, on its lowest point; `chars` are the palette's characters in order, `fine` how close its points lie (1: as close as drawn near). */
export function buildFish(def: FishDef, chars: readonly string[], fine = 1): FishGeometry {
  const colorOf = (key: string) => {
    const i = chars.indexOf(key)
    if (i < 0) throw new Error(`fish: no colour "${key}" in the palette`)
    return i + 1
  }
  const sheets = new FishSheets()
  const body = new FishSkin(
    def.body,
    def.fins.some((f) => f.is === 'tail'),
  )
  body.build(sheets, colorOf, fine)
  for (const f of def.fins) buildFin(f, body, sheets, colorOf, fine)
  for (const e of def.eyes) body.eye(e, sheets, colorOf, fine)
  if (def.hulls.length || def.tubes.length) {
    const less = 0.4 + 0.6 * fine
    const tubes = def.tubes.map((t) => ({ ...t, sides: Math.max(4, Math.round(t.sides * less)), steps: Math.ceil(t.steps * fine) }))
    sheets.take(buildInsect({ size: [0, 0, 0], bones: [], hulls: def.hulls, tubes, legs: [], feelers: [] }, chars, less))
  }
  const { out } = sheets
  const low = [Infinity, Infinity, Infinity]
  const high = [-Infinity, -Infinity, -Infinity]
  out.position.forEach((v, i) => {
    low[i % 3] = Math.min(low[i % 3]!, v)
    high[i % 3] = Math.max(high[i % 3]!, v)
  })
  const from = [(low[0]! + high[0]!) / 2, low[1]!, (low[2]! + high[2]!) / 2]
  for (let i = 0; i < out.position.length; i++) out.position[i]! -= from[i % 3]!
  return out
}
