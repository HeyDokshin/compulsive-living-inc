/**
 * How a thing for sale is shown (content/shop/shop.display.json5): which rule fits it, how big and how high it
 * stands. Pure: no world, no three.js.
 */
import { z, type RegistryEntry } from '@sdk'

type Vec3 = readonly [number, number, number]

export const ShowSchema = z.looseObject({
  id: z.string(),
  /** What it is for: things with the tag, only things much wider than high, or (neither) everything. */
  tag: z.string().optional(),
  flat: z.boolean().default(false),
  as: z.enum(['thing', 'packets', 'roll', 'board']),
  stand: z.string().optional(),
  top: z.number().min(0).default(0),
  out: z.number().default(0),
  lean: z.number().default(0),
  turn: z.number().default(0),
  size: z.tuple([z.number().positive(), z.number().positive(), z.number().positive()]).default([0.6, 0.7, 0.6]),
  most: z.number().positive().default(1),
  pattern: z.number().positive().default(1),
  order: z.number().default(0),
})
export type ShowDef = z.infer<typeof ShowSchema> & RegistryEntry

/** A thing this much lower than it is wide is shown as a flat one. */
const FLAT = 0.2

/** The first rule for a thing with these tags and (if known) this size. */
export function ruleFor(rules: readonly ShowDef[], tags: readonly string[], size: Vec3 | null): ShowDef | undefined {
  const flat = !!size && size[1] < Math.max(size[0], size[2]) * FLAT
  return rules.find((r) => (r.tag ? tags.includes(r.tag.replace('#', '')) : !r.flat || flat))
}

/** How big a thing is drawn to fit the rule's box once leant (radians), and how far it is lifted to stand on its lowest point. */
export function fit(size: Vec3, lean: number, box: Vec3, most: number): { scale: number; lift: number } {
  const c = Math.abs(Math.cos(lean))
  const s = Math.abs(Math.sin(lean))
  const up = size[1] * c + size[2] * s
  const deep = size[1] * s + size[2] * c
  const scale = Math.min(most, box[0] / size[0], box[1] / up, box[2] / deep)
  // it stands on the middle of its bottom: what swings below that when it leans
  const low = Math.min(0, size[1] * Math.cos(lean)) - (size[2] / 2) * s
  return { scale, lift: Math.abs(low) * scale }
}
