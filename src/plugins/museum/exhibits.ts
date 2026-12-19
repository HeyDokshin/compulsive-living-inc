/**
 * Thematic exhibits for the museum's additional halls (Stage 32 / HEY-29).
 * Keeps placement (`hallId`, `slotIndex`), display identity (`donatedForExhibit`), and reward
 * eligibility (`isExhibitComplete`, `claimExhibitReward`) cleanly separated from rendering.
 */
import { z, type RegistryEntry } from '@sdk'

export const EXTRA_HALLS = [
  { id: 'museum:hall_expeditions', name: 'Зал экспедиций', icon: '🧭' },
  { id: 'museum:hall_memory', name: 'Зал памяти острова', icon: '📜' },
] as const

export interface ThematicExhibitDef extends RegistryEntry {
  /** Layout / interior ID where this exhibit is placed (`museum:hall_expeditions`, `museum:hall_memory`, …). */
  hallId: string
  /** Which showcase (run of `E` cells, in reading order) of `hallId` it fills. */
  slotIndex: number
  title: string
  curatorText: string
  /** Catalog species on show, one per cell of the showcase; all of them donated completes it. */
  speciesIds: string[]
  reward: { bells: number }
  /** A showcase of rarities: its species may be rare (the others hold common ones only, so anyone can
   * complete them), its reward is bigger, and the hall's keepsake does not wait for it. */
  rare: boolean
}

export const ThematicExhibitSchema = z.looseObject({
  id: z.string(),
  hallId: z.string(),
  slotIndex: z.number().int().min(0),
  title: z.string(),
  curatorText: z.string(),
  speciesIds: z.array(z.string()).min(1),
  reward: z.object({ bells: z.number().int().min(0).default(0) }).default({ bells: 0 }),
  rare: z.boolean().default(false),
})

/** A hall is done when every thematic exhibit in it is; rarity showcases are a bonus, not a requirement. */
export function isHallDone(inHall: readonly ThematicExhibitDef[], isExhibitDone: (id: string) => boolean): boolean {
  const required = inHall.filter((e) => !e.rare)
  return required.length > 0 && required.every((e) => isExhibitDone(e.id))
}

export interface ExhibitRewardState {
  /** Exhibit ID → dayIndex when its completion reward was claimed. */
  claimed: Record<string, number>
}

export function freshExhibitState(): ExhibitRewardState {
  return { claimed: {} }
}

export function loadExhibitState(raw: unknown): ExhibitRewardState {
  const out = freshExhibitState()
  if (!raw || typeof raw !== 'object') return out
  const r = raw as Record<string, unknown>
  if (r.claimed && typeof r.claimed === 'object') {
    for (const [k, v] of Object.entries(r.claimed as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v)) out.claimed[k] = v
    }
  }
  return out
}

/** Donated species IDs matching this exhibit (in definition order). */
export function donatedForExhibit(exhibit: ThematicExhibitDef, donated: (id: string) => boolean): string[] {
  return exhibit.speciesIds.filter((id) => donated(id))
}

/** True when every species of the exhibit has been donated. */
export function isExhibitComplete(exhibit: ThematicExhibitDef, donated: (id: string) => boolean): boolean {
  return exhibit.speciesIds.every(donated)
}

/** Claim the one-time completion reward for a thematic exhibit. Idempotent across reloads. */
export function claimExhibitReward(
  state: ExhibitRewardState,
  exhibits: readonly ThematicExhibitDef[],
  exhibitId: string,
  donated: (id: string) => boolean,
  dayIndex: number,
): { claimed: boolean; bells: number } {
  const ex = exhibits.find((e) => e.id === exhibitId)
  if (!ex || !isExhibitComplete(ex, donated)) return { claimed: false, bells: 0 }
  if (ex.id in state.claimed) return { claimed: false, bells: 0 }
  state.claimed[ex.id] = dayIndex
  return { claimed: true, bells: ex.reward.bells }
}
