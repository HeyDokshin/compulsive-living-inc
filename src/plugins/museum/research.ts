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
  /** Optional filter: for `museum:donated` matches species `kind` or exact `id`; for `expeditions:note` the note's
   * `id` or its islet (`place`); for the other `expeditions:*` the `place`. */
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
  /** Its model on the pedestal. */
  model: string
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
        model: z.string(),
      }),
    )
    .min(1),
})

export interface ResearchState {
  /** Step ID → dayIndex when completed. */
  completedSteps: Record<string, number>
  /** Artifact ID → dayIndex when unlocked. */
  unlockedArtifacts: Record<string, number>
  /** Step ID → dayIndex when its one-time reward was claimed. */
  claimedRewards: Record<string, number>
}

export function freshResearchState(): ResearchState {
  return { completedSteps: {}, unlockedArtifacts: {}, claimedRewards: {} }
}

/**
 * Version 1 counted each step's progress as events came (`progress`); now steps are worked out from what was
 * done, so that count is dropped. Completed steps, artifacts and rewards stay.
 */
export function migrateResearchState(raw: unknown): ResearchState {
  if (!raw || typeof raw !== 'object') return freshResearchState()
  const { progress: _counted, ...rest } = raw as Record<string, unknown>
  return { ...freshResearchState(), ...(rest as Partial<ResearchState>) }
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

/** What has been done on the island, whenever it was done. */
export interface ResearchFacts {
  donated: ReadonlyArray<{ id: string; kind: string }>
  /** Expedition places visited, notes read (and on which islet), places whose route is finished. */
  arrived: readonly string[]
  notes: ReadonlyArray<{ id: string; place: string }>
  finished: readonly string[]
}

function matching(step: ResearchStepDef, facts: ResearchFacts): number {
  const ok = (id: string) => !step.filter || step.filter === id
  if (step.event === 'museum:donated') return facts.donated.filter((d) => ok(d.id) || ok(d.kind)).length
  if (step.event === 'expeditions:note') return facts.notes.filter((n) => ok(n.id) || ok(n.place)).length
  return (step.event === 'expeditions:arrived' ? facts.arrived : facts.finished).filter(ok).length
}

/**
 * Complete, in order, every step the facts already allow; returns the newly completed ones. Working from
 * facts (not from events as they happen) means nothing done earlier is missed: gifts and routes can't be
 * repeated. Within a chain a fact counts once: the third «give a fish» needs three fish.
 */
export function reconcileResearch(state: ResearchState, chains: readonly ResearchChainDef[], facts: ResearchFacts, dayIndex: number): ResearchStepDef[] {
  const completed: ResearchStepDef[] = []
  for (const chain of chains) {
    const needed = new Map<string, number>()
    for (const step of chain.steps) {
      const key = `${step.event}|${step.filter ?? ''}`
      const need = (needed.get(key) ?? 0) + step.count
      needed.set(key, need)
      if (step.id in state.completedSteps) continue
      if (matching(step, facts) < need) break
      state.completedSteps[step.id] = dayIndex
      if (step.artifactId) state.unlockedArtifacts[step.artifactId] ??= dayIndex
      completed.push(step)
    }
  }
  return completed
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
