/** What a villager wears: palette, hand prop and model for an outfit, and the parts of a rig (tested in tests/plugins/villagers/dress.test.ts). */
import type { Entity } from '@sdk'
import type { OutfitDef, VillagerDef } from './types'

const FUR_KEYS = ['s', 'S', 'd', 'n', 'i', 'w', 'y'] as const

/** How a villager is dressed for an outfit (their own, if none is named or there is no such outfit any more). */
export function dressOf(v: VillagerDef, outfitOf: (id: string) => OutfitDef | undefined, outfitId?: string) {
  const own = v.outfit ? outfitOf(v.outfit) : undefined
  const other = outfitId && outfitId !== v.outfit ? outfitOf(outfitId) : undefined
  return v.skin ? skinned(v, own, other) : pieced(v, own, other)
}

/** Someone with a model has their clothes modelled on: another outfit is a scarf, a model of its own, or nothing to them. */
function skinned(v: VillagerDef, own: OutfitDef | undefined, other: OutfitDef | undefined) {
  const parts: Record<string, string> = {}
  // (what is wrapped round one is no other outfit: what they carry in their own stays in the hand)
  const look = { parts, wear: v.wear, palette: v.colors, prop: v.prop ?? own?.prop, skin: v.skin }
  if (!other) return look
  const { wrap } = other.parts
  if (wrap && v.scarf) return { ...look, palette: { ...v.colors, ...(other.colors.k ? { [v.scarf]: other.colors.k } : {}) } }
  if (wrap) {
    // (what is round the neck would come through it, and is put aside)
    const { neck: _, ...rest } = v.wear ?? {}
    return { ...look, wear: { ...rest, wrap }, palette: { ...v.colors, ...other.colors } }
  }
  const skin = v.skins?.[other.id]
  return skin ? { ...look, prop: other.prop, skin } : look
}

/** Someone put together of a rig's parts: anatomy of their kind under the clothes, and their fur in any of them. */
function pieced(v: VillagerDef, own: OutfitDef | undefined, other: OutfitDef | undefined) {
  const out = other ?? own
  const parts: Record<string, string> = {
    hat: 'none',
    glasses: 'none',
    facial: 'none',
    top: 'wardrobe:top_knit',
    outer: 'none',
    neck: 'none',
    bag: 'none',
    tail: 'none',
    ...v.anatomy,
    head: v.head,
    ...out?.parts,
  }
  const palette: Record<string, string> = other ? { ...v.colors, ...out?.colors } : { ...out?.colors, ...v.colors }
  if (other) for (const k of FUR_KEYS) if (v.colors[k]) palette[k] = v.colors[k]!
  return { parts, wear: undefined, palette, prop: other ? out?.prop : (v.prop ?? out?.prop), skin: undefined }
}

/** What they are drawn by, so dressed. */
export const modelIn = (v: VillagerDef, { parts, wear, palette, skin }: ReturnType<typeof dressOf>) =>
  ({
    shape: 'rig',
    ref: 'core:chibi',
    scale: (v.scale ?? 1) / 12,
    palette,
    parts,
    wear,
    skin,
    face: v.face,
    size: [1, 1, 1],
    color: '#fff',
    anchor: 'bottom',
  }) satisfies Entity['model']

/** The soft shadow under them. */
export const shadowOf = (v: VillagerDef) => ({ radius: 0.38 * (v.scale ?? 1), opacity: 0.34 })

/** What of a body follows from who they are and what they have on. */
const DRAWN = ['scale', 'palette', 'parts', 'wear', 'skin', 'face'] as const

/** A body from a save made when they had another model, other colours or another height, or without a thing of their own: as they are now (true: it was not). */
export function bringUpToDate(body: Entity, v: VillagerDef, look: ReturnType<typeof dressOf>): boolean {
  const now = modelIn(v, look)
  if (!body.model || DRAWN.every((k) => JSON.stringify(body.model![k]) === JSON.stringify(now[k]))) return false
  body.model = now
  if (body.blobShadow) body.blobShadow = shadowOf(v)
  return true
}
