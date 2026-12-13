/**
 * Thematic exhibits for the museum's additional halls (Stage 32 / HEY-29).
 * Keeps placement (`hallId`, `slotIndex`), display identity (`displayedSpecies`), and reward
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
  /** Reading-order `E` slot index within `hallId`. */
  slotIndex: number
  title: string
  curatorText: string
  /** Reproducible catalog species IDs that satisfy this exhibit (any `requiredCount` donated completes it). */
  speciesIds: string[]
  requiredCount: number
  reward: { bells: number }
}

export const ThematicExhibitSchema = z.looseObject({
  id: z.string(),
  hallId: z.string(),
  slotIndex: z.number().int().min(0),
  title: z.string(),
  curatorText: z.string(),
  speciesIds: z.array(z.string()).min(1),
  requiredCount: z.number().int().min(1).default(1),
  reward: z.object({ bells: z.number().int().min(0).default(0) }).default({ bells: 0 }),
})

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

/** First donated species ID to display on the exhibit's pedestal, or null if none donated yet. */
export function displayedSpecies(exhibit: ThematicExhibitDef, donated: (id: string) => boolean): string | null {
  return donatedForExhibit(exhibit, donated)[0] ?? null
}

/** True when enough species from `exhibit.speciesIds` have been donated. */
export function isExhibitComplete(exhibit: ThematicExhibitDef, donated: (id: string) => boolean): boolean {
  return donatedForExhibit(exhibit, donated).length >= exhibit.requiredCount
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
