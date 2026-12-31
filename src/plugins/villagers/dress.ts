/** What a villager wears: rig parts, palette, hand prop and skinned model for an outfit (tested in tests/plugins/villagers/dress.test.ts). */
import type { OutfitDef, VillagerDef } from './types'

const FUR_KEYS = ['s', 'S', 'd', 'n', 'i', 'w', 'y'] as const

/** Compose a villager's modular rig parts, palette & hand prop for a given outfit id. */
export function dressOf(v: VillagerDef, outfitOf: (id: string) => OutfitDef | undefined, outfitId?: string) {
  const chosenId = outfitId ?? v.outfit
  const out = chosenId ? outfitOf(chosenId) : undefined
  if (v.skin && out?.parts.wrap) {
    // (what is wrapped round one is no other outfit: what they carry in their own stays in the hand)
    const prop = v.prop ?? (v.outfit ? outfitOf(v.outfit)?.prop : undefined)
    return { parts: {} as Record<string, string>, wear: { wrap: out.parts.wrap }, palette: { ...v.colors, ...out.colors }, prop, skin: v.skin }
  }
  const swapped = !!outfitId && outfitId !== v.outfit
  // Start with neutral rig slots, apply species anatomy (tail, paws, talons, fur chest), then layer modular clothing items!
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
  // a skinned body does not wear the outfit's clothes: only their own colours are dyes for it
  const own = v.skin ? v.colors : { ...out?.colors, ...v.colors }
  // Preserve species fur colors on any outfit; use custom clothing colors on their signature outfit or outfit defaults when swapped.
  const palette: Record<string, string> = swapped ? { ...v.colors, ...out?.colors } : own
  if (swapped) {
    for (const k of FUR_KEYS) if (v.colors[k]) palette[k] = v.colors[k]!
  }
  const prop = swapped ? out?.prop : (v.prop ?? out?.prop)
  // the skinned body has its own clothes modelled on: another outfit has a model of its own, or is worn by the rig
  return { parts, wear: undefined, palette, prop, skin: swapped ? v.skins?.[outfitId] : v.skin }
}
