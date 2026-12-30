/**
 * The ways to the lighthouse finale (pure, tested in tests/plugins/lighthouse/finale.test.ts). The finale's
 * chapters open by what the player has done on three paths — exploration, friendship, projects — and never
 * ask for all of a collection. Some steps must be taken; of the optional ones only so many: another way will do.
 */
import { questOrder, type StoryChapter, type StoryQuest } from './story'

export const PATHS = ['exploration', 'friendship', 'projects'] as const
export type Path = (typeof PATHS)[number]

export interface FinaleStep {
  path: Path
  /** What is counted: finds · islets · routes · friends · stories · projects · office · rating. */
  metric: string
  count: number
  /** Text key of the step as shown (`{count}` filled in). */
  text: string
  /** One of the steps of which only `need` are wanted. */
  optional?: boolean
}

export interface FinaleChapter {
  id: string
  order: number
  /** How many of the optional steps open the chapter. */
  need: number
  steps: FinaleStep[]
}

/** What the player has of each thing counted. */
export type Counts = Readonly<Record<string, number>>

export interface ChapterState {
  steps: Array<FinaleStep & { have: number; done: boolean }>
  optional: { done: number; need: number }
  /** Every step that must be taken is, and enough of the optional ones. */
  ready: boolean
}

/** All there is to play, in its order: the lighthouse story, then the open chapters of the finale. A closed one is not there yet. */
export function playOrder(
  story: readonly StoryChapter[],
  finale: readonly StoryChapter[],
  open: readonly string[],
  quests: readonly StoryQuest[],
): StoryQuest[] {
  return [
    ...questOrder(story, quests),
    ...questOrder(
      finale.filter((c) => open.includes(c.id)),
      quests,
    ),
  ]
}

export function chapterState(chapter: FinaleChapter, counts: Counts): ChapterState {
  const steps = chapter.steps.map((s) => {
    const have = Math.max(0, Math.min(s.count, Math.floor(counts[s.metric] ?? 0)))
    return { ...s, have, done: have >= s.count }
  })
  const done = steps.filter((s) => s.optional && s.done).length
  return { steps, optional: { done, need: chapter.need }, ready: steps.every((s) => s.optional || s.done) && done >= chapter.need }
}

/**
 * The chapters open now, in their order. They open one after another once the lighthouse story is told;
 * one that was open stays open (a friend may move away, the finale does not go back).
 */
export function openChapters(chapters: readonly FinaleChapter[], counts: Counts, already: readonly string[], storyDone: boolean): string[] {
  const out: string[] = []
  for (const c of [...chapters].sort((a, b) => a.order - b.order)) {
    if (!already.includes(c.id) && !(storyDone && chapterState(c, counts).ready)) break
    out.push(c.id)
  }
  return out
}
