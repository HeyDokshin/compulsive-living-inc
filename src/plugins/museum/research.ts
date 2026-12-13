/**
 * Museum Research Chains (Stage 32 / HEY-37): 3 independent chains, 18 quests, 12 archival artifacts.
 * Pure, island-scoped progression kept separate from the rotating daily-task pool.
 * Every chain, step, and artifact uses stable IDs with zero shared completion flags.
 */
import { z, type RegistryEntry } from '@sdk'

export const ResearchEventKind = z.enum(['museum:donated', 'expeditions:arrived', 'expeditions:note', 'expeditions:finished'])
export type ResearchEventKind = z.infer<typeof ResearchEventKind>

export interface ResearchStepDef {
  id: string
  title: string
  description: string
  event: ResearchEventKind
  /** Optional filter: for `museum:donated` matches species `kind` or exact `id`; for `expeditions:*` matches `place` or `note`. */
  filter?: string
  count: number
  /** Optional archival artifact ID unlocked when this step completes. */
  artifactId?: string
  reward: { bells: number }
}

export interface ResearchArtifactDef {
  id: string
  title: string
  lore: string
}

export interface ResearchChainDef extends RegistryEntry {
  title: string
  summary: string
  steps: ResearchStepDef[]
  artifacts: ResearchArtifactDef[]
}

export const ResearchChainSchema = z.looseObject({
  id: z.string(),
  title: z.string(),
  summary: z.string(),
  steps: z
    .array(
      z.object({
        id: z.string(),
        title: z.string(),
        description: z.string(),
        event: ResearchEventKind,
        filter: z.string().optional(),
        count: z.number().int().min(1).default(1),
        artifactId: z.string().optional(),
        reward: z.object({ bells: z.number().int().min(0).default(0) }).default({ bells: 0 }),
      }),
    )
    .min(1),
  artifacts: z
    .array(
      z.object({
        id: z.string(),
        title: z.string(),
        lore: z.string(),
      }),
    )
    .min(1),
})

export interface ResearchState {
  /** Step ID → current progress count. */
  progress: Record<string, number>
  /** Step ID → dayIndex when completed. */
  completedSteps: Record<string, number>
  /** Artifact ID → dayIndex when unlocked. */
  unlockedArtifacts: Record<string, number>
  /** Step ID → dayIndex when its one-time reward was claimed. */
  claimedRewards: Record<string, number>
}

export function freshResearchState(): ResearchState {
  return { progress: {}, completedSteps: {}, unlockedArtifacts: {}, claimedRewards: {} }
}

export function loadResearchState(raw: unknown): ResearchState {
  const out = freshResearchState()
  if (!raw || typeof raw !== 'object') return out
  const r = raw as Record<string, unknown>
  const copyNums = (src: unknown, dst: Record<string, number>) => {
    if (!src || typeof src !== 'object') return
    for (const [k, v] of Object.entries(src as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v)) dst[k] = v
    }
  }
  copyNums(r.progress, out.progress)
  copyNums(r.completedSteps, out.completedSteps)
  copyNums(r.unlockedArtifacts, out.unlockedArtifacts)
  copyNums(r.claimedRewards, out.claimedRewards)
  return out
}

/** First incomplete step of a chain, or null if all steps of that chain are completed. */
export function activeStepOf(state: ResearchState, chain: ResearchChainDef): ResearchStepDef | null {
  for (const step of chain.steps) {
    if (!(step.id in state.completedSteps)) return step
  }
  return null
}

export function isChainComplete(state: ResearchState, chain: ResearchChainDef): boolean {
  return chain.steps.every((s) => s.id in state.completedSteps)
}

/**
 * Record a gameplay event against all independent research chains.
 * Only each chain's currently active step advances; already-completed steps and artifacts are never
 * re-triggered on replay.
 */
export function recordResearchEvent(
  state: ResearchState,
  chains: readonly ResearchChainDef[],
  event: ResearchEventKind,
  tags: readonly string[],
  dayIndex: number,
): { completedSteps: ResearchStepDef[]; unlockedArtifacts: ResearchArtifactDef[] } {
  const completedSteps: ResearchStepDef[] = []
  const unlockedArtifacts: ResearchArtifactDef[] = []
  for (const chain of chains) {
    const step = activeStepOf(state, chain)
    if (!step || step.event !== event) continue
    if (step.filter && !tags.includes(step.filter)) continue
    const next = Math.min(step.count, (state.progress[step.id] ?? 0) + 1)
    state.progress[step.id] = next
    if (next >= step.count && !(step.id in state.completedSteps)) {
      state.completedSteps[step.id] = dayIndex
      completedSteps.push(step)
      if (step.artifactId && !(step.artifactId in state.unlockedArtifacts)) {
        const art = chain.artifacts.find((a) => a.id === step.artifactId)
        if (art) {
          state.unlockedArtifacts[art.id] = dayIndex
          unlockedArtifacts.push(art)
        }
      }
    }
  }
  return { completedSteps, unlockedArtifacts }
}

/** Claim the one-time bells reward for a completed research step. Idempotent across reloads. */
export function claimResearchReward(
  state: ResearchState,
  chains: readonly ResearchChainDef[],
  stepId: string,
  dayIndex: number,
): { claimed: boolean; bells: number } {
  if (!(stepId in state.completedSteps)) return { claimed: false, bells: 0 }
  if (stepId in state.claimedRewards) return { claimed: false, bells: 0 }
  for (const chain of chains) {
    const step = chain.steps.find((s) => s.id === stepId)
    if (!step) continue
    state.claimedRewards[stepId] = dayIndex
    return { claimed: true, bells: step.reward.bells }
  }
  return { claimed: false, bells: 0 }
}
