/** What a villager wears: dyes, the thing in their hand, what is put on over their model (tested in tests/plugins/villagers/dress.test.ts). */
import type { Entity } from '@sdk'
import type { OutfitDef, VillagerDef } from './types'

export interface Dress {
  /** The model they are drawn by. */
  skin: string
  palette: Record<string, string>
  wear?: Record<string, string>
  prop?: string
}

/** How a villager is dressed for an outfit: as they always are, if none is named, there is no such outfit any more or it is nothing to them. */
export function dressOf(v: VillagerDef, outfitOf: (id: string) => OutfitDef | undefined, outfitId?: string): Dress {
  const own: Dress = { skin: v.skin, palette: v.colors, wear: v.wear, prop: v.prop }
  const outfit = outfitId ? outfitOf(outfitId) : undefined
  if (!outfit) return own
  // (with a scarf round the neck they carry what they always do)
  const { wrap } = outfit
  if (wrap && v.scarf) return { ...own, palette: { ...v.colors, ...(outfit.colors.k ? { [v.scarf]: outfit.colors.k } : {}) } }
  if (wrap) {
    // (what is round the neck would come through it, and is put aside)
    const { neck: _, ...rest } = v.wear ?? {}
    return { ...own, wear: { ...rest, wrap }, palette: { ...v.colors, ...outfit.colors } }
  }
  const skin = v.skins?.[outfit.id]
  return skin ? { ...own, skin, prop: outfit.prop } : own
}

/** What they are drawn by, so dressed. */
export const modelIn = (v: VillagerDef, { palette, wear, skin }: Dress) =>
  ({
    shape: 'skinned',
    ref: skin,
    scale: v.scale ?? 1,
    palette,
    wear,
    face: v.face,
    size: [1, 1, 1],
    color: '#fff',
    anchor: 'bottom',
  }) satisfies Entity['model']

/** The soft shadow under them. */
export const shadowOf = (v: VillagerDef) => ({ radius: 0.38 * (v.scale ?? 1), opacity: 0.34 })

/** What of a body follows from who they are and what they have on. */
const DRAWN = ['shape', 'ref', 'scale', 'palette', 'wear', 'face'] as const

/** A body from a save made when they had another model, other colours or another height, or without a thing of their own: as they are now (true: it was not). */
export function bringUpToDate(body: Entity, v: VillagerDef, dress: Dress): boolean {
  const now = modelIn(v, dress)
  if (!body.model || DRAWN.every((k) => JSON.stringify(body.model![k]) === JSON.stringify(now[k]))) return false
  body.model = now
  if (body.blobShadow) body.blobShadow = shadowOf(v)
  return true
}
