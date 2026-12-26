/** The lighthouse story's data shapes and the saved state (shared by the plugin and the atlas). */
import { jitter, type PlaceKind, type RegistryEntry, type ui } from '@sdk'
import type { StoryQuest, StoryState } from './story'

export interface Reward {
  items?: Array<{ item: string; count: number }>
  bells?: number
}
export type Opens = 'atlas' | 'hints' | 'tower' | 'light'
export interface ChapterDef extends RegistryEntry {
  order: number
  title: string
  start?: string
  end?: string
  opens?: Opens
  reward?: Reward
  /** A narrator writes when the chapter is done: `from` and `text` are text keys. */
  letter?: { from: string; text: string; gift?: { item: string; count: number } }
}
export interface QuestDef extends RegistryEntry, StoryQuest {
  title: string
  scene?: string
}
export interface FindDef extends RegistryEntry {
  kind: PlaceKind
  page: string
  title: string
  note: string
}
export interface PageDef extends RegistryEntry {
  order: number
  title: string
  text: string
  /** Its picture, one of `ui.Icon`. */
  icon: ui.IconName
  reward?: Reward
}

/** What other plugins may ask about the story. */
export interface LighthouseStory {
  /** What the story has opened so far: atlas · hints · tower · light; `ferry` — boats find the island (the tower stands). */
  has(what: Opens | 'ferry'): boolean
  /** The chapter being played (null: the story hasn't begun). */
  chapter(): string | null
}

export interface Cell {
  x: number
  y: number
  z: number
}
export interface Sites {
  lighthouse: Cell | null
  finds: Record<string, Cell>
}
export interface Saved {
  story: StoryState
  sites: Sites
  /** Chapters of the finale that have opened (they stay open). */
  finale: string[]
}

/** Where the pages not yet found lie, roughly: a circle around each, not centred on it. */
export function hintCircles(saved: Saved, radius: number): Array<{ x: number; z: number; ring: number }> {
  const out: Array<{ x: number; z: number; ring: number }> = []
  for (const [id, c] of Object.entries(saved.sites.finds)) {
    if (saved.story.finds.includes(id)) continue
    const a = jitter(c.x, c.z, 11) * Math.PI * 2
    const r = jitter(c.z, c.x, 13) * radius * 0.6
    out.push({ x: c.x + 0.5 + Math.cos(a) * r, z: c.z + 0.5 + Math.sin(a) * r, ring: radius })
  }
  return out
}
