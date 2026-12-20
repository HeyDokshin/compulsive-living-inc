/** What the neighbours' stories are made of (content/stories) and what is kept of them. */
import type { PlaceKind, RegistryEntry } from '@sdk'
import type { ChapterText } from './script'
import type { ArcState, Ending, Way } from './story'

export interface Reward {
  items?: Array<{ item: string; count: number }>
  bells?: number
  /** A recipe they share (`crafting:recipes`). */
  recipe?: string
}

/** A way as the player reads it. */
export interface WayDef extends Way {
  /** What to do: «Принести три древесины». */
  label: string
  /** Said when it's done: «Вот три древесины». */
  hand: string
  /** Where to look. */
  hint?: string
}

export interface ChapterDef extends RegistryEntry, ChapterText {
  arc: string
  order: number
  title: string
  task: { title: string; ways: WayDef[] }
  letter: string
  reward: Reward
}

export interface EndingDef {
  title: string
  /** A few words for the journal. */
  text: string
  /** The big piece's variant: what stands at their place now, and what the player gets. */
  variant: string
  /** What is said of the place when one looks at it. */
  look: string
}

export interface ArcDef extends RegistryEntry {
  villager: string
  order: number
  title: string
  about: string
  /** Where they like to be once the first chapter is over: two decor pieces side by side. */
  place: {
    kind: PlaceKind
    name: string
    look: string
    big: { piece: string; variant: string }
    small: { piece: string; variant: string }
    /** Hours they spend there ([from, to)). */
    hours: [number, number]
  }
  keepsake: string
  recipe: string
  endings: Record<Ending, EndingDef>
}

/** A story of two neighbours: one chapter, open once both their own stories are over, however those ended. */
export interface CrossDef extends RegistryEntry {
  host: string
  guest: string
  /** Arcs that must be over. */
  needs: string[]
  order: number
  title: string
  about: string
  /** Afterwards the guest spends these hours at the host's place ([from, to)). */
  hours: [number, number]
  chapter: Omit<ChapterDef, 'arc' | 'order'>
}

/** A recipe for a thing they need: asked for in their story, apart from the day's lucky roll (which may tell it for nothing). */
export interface ExchangeDef extends RegistryEntry {
  villager: string
  recipe: string
  /** An item id or a `#tag`. */
  wants: string
  count: number
  /** Open once this many chapters of their story are done. */
  after: number
  /** The button: «Обменять комод на чертёж колокольчика». */
  offer: string
  need: string
  thanks: string
}

/** A story as the plugin tells it: a neighbour's own arc, or a story of two (`guest`). */
export type Tale = ArcDef | CrossTale
export interface CrossTale extends RegistryEntry {
  /** Who tells it (the host). */
  villager: string
  guest: string
  needs: string[]
  order: number
  title: string
  about: string
  hours: [number, number]
}
export const isArc = (t: Tale): t is ArcDef => !('guest' in t)

export interface Cell {
  x: number
  y: number
  z: number
}

export interface Saved {
  /** By story id: the neighbours' own arcs and the stories of two. */
  arcs: Record<string, ArcState>
  /** Where each story's place stands (its left cell). */
  spots: Record<string, Cell>
  /** Where a `visit` way of the current chapter leads (arc → way → cell). */
  goals: Record<string, Record<number, { x: number; z: number; fallback?: boolean }>>
}
