/**
 * The lighthouse story's pure part (tested in tests/plugins/lighthouse/lighthouse.test.ts): chapters of main quests
 * that go one after another, the saved state, and how game events move the active quest along.
 * Nothing here knows about the world, the screen or the date: a quest is done once and stays done.
 */

export interface StoryChapter {
  id: string
  order: number
}

export interface StoryQuest {
  id: string
  chapter: string
  order: number
  /** What counts: catch · interact · pick · talk · gift · donate · craft · cook · sell · open · find · deliver · visit · invite · night. */
  track: string
  params?: Record<string, unknown>
  /** The goal (for `deliver`: how many of `params.item`; for `find`: finds made in all). */
  count: number
}

export interface StoryState {
  /** The story has begun (Капа told about the lighthouse). */
  started: boolean
  /** Main quests done, in the order they were done. */
  done: string[]
  /** Progress of the active quest (event quests count from when they became active). */
  progress: Record<string, number>
  /** Neighbours already asked for the active `talk` quest. */
  talked: string[]
  /** Finds made (ids). */
  finds: string[]
  /** Atlas pages whose reward was given. */
  pages: string[]
  /** Answers given in scenes (`choose:<key>:<value>`). */
  choices: Record<string, string>
  /** Scenes still to play (they play when nothing else is going on; kept over a reload). */
  scenes: string[]
}

export const freshStory = (): StoryState => ({ started: false, done: [], progress: {}, talked: [], finds: [], pages: [], choices: {}, scenes: [] })

/** Main quests in the order they're played: by chapter, then by their order in it. */
export function questOrder(chapters: readonly StoryChapter[], quests: readonly StoryQuest[]): StoryQuest[] {
  const rank = new Map(chapters.map((c) => [c.id, c.order]))
  return quests.filter((q) => rank.has(q.chapter)).sort((a, b) => rank.get(a.chapter)! - rank.get(b.chapter)! || a.order - b.order || (a.id < b.id ? -1 : 1))
}

/** The quest to do now (null: not started, or everything's done). */
export function activeQuest(order: readonly StoryQuest[], state: Pick<StoryState, 'started' | 'done'>): StoryQuest | null {
  if (!state.started) return null
  return order.find((q) => !state.done.includes(q.id)) ?? null
}

/** Every quest of the chapter is done. */
export function chapterDone(order: readonly StoryQuest[], chapter: string, done: readonly string[]): boolean {
  const qs = order.filter((q) => q.chapter === chapter)
  return qs.length > 0 && qs.every((q) => done.includes(q.id))
}

/** The chapter being played (the active quest's), or the last one when all is done. */
export function currentChapter(order: readonly StoryQuest[], state: Pick<StoryState, 'started' | 'done'>): string | null {
  if (!state.started || !order.length) return null
  return activeQuest(order, state)?.chapter ?? order[order.length - 1]!.chapter
}

/** How far the quest is: stored progress, or (for finds) what's been found so far. */
export function progressOf(q: StoryQuest, state: Pick<StoryState, 'progress' | 'finds'>): number {
  if (q.track === 'find') return Math.min(q.count, state.finds.length)
  return Math.min(q.count, state.progress[q.id] ?? 0)
}

/**
 * Move the active quest on, if it counts this (`track` and a matching `params`). Returns the quest
 * when this finished it (the caller marks it done, plays its scene, gives the reward).
 */
export function bump(
  order: readonly StoryQuest[],
  state: StoryState,
  track: string,
  by: number,
  match: (params: Record<string, unknown>) => boolean = () => true,
): StoryQuest | null {
  const q = activeQuest(order, state)
  if (!q || q.track !== track || by <= 0 || !match(q.params ?? {})) return null
  if (track === 'find') return state.finds.length >= q.count ? q : null
  state.progress[q.id] = Math.min(q.count, (state.progress[q.id] ?? 0) + by)
  return state.progress[q.id]! >= q.count ? q : null
}

/** Mark a quest done; the next one starts from scratch (talks asked anew). */
export function complete(state: StoryState, q: StoryQuest): void {
  if (state.done.includes(q.id)) return
  state.done.push(q.id)
  delete state.progress[q.id]
  state.talked = []
}

/**
 * What was there before the quest became active counts too: atlas pages found (`finds`), and whatever `had` tells of (gifts
 * to the museum, shells in the pockets). Such things may be done only once, or be gone: asked for anew, the quest could
 * never be finished. Returns the quest when it is met by that alone; its progress never goes back.
 */
export function settled(order: readonly StoryQuest[], state: StoryState, had: (q: StoryQuest) => number = () => 0): StoryQuest | null {
  const q = activeQuest(order, state)
  if (!q) return null
  if (q.track === 'find') return state.finds.length >= q.count ? q : null
  const n = Math.min(q.count, had(q))
  if (n > (state.progress[q.id] ?? 0)) state.progress[q.id] = n
  return n >= q.count ? q : null
}

/** A saved state brought up to date: unknown fields filled, lists de-duplicated. */
export function loadStory(d: Partial<StoryState> | null | undefined): StoryState {
  const s = { ...freshStory(), ...d }
  const uniq = (a: unknown) => (Array.isArray(a) ? [...new Set(a.filter((x): x is string => typeof x === 'string'))] : [])
  return {
    started: !!s.started,
    done: uniq(s.done),
    progress: typeof s.progress === 'object' && s.progress ? { ...s.progress } : {},
    talked: uniq(s.talked),
    finds: uniq(s.finds),
    pages: uniq(s.pages),
    choices: typeof s.choices === 'object' && s.choices ? { ...s.choices } : {},
    scenes: Array.isArray(s.scenes) ? s.scenes.filter((x): x is string => typeof x === 'string') : [],
  }
}

/**
 * Whether a chapter that opens something is done. Asked every frame (the light): it is looked up anew only when another
 * quest is done (`done` grows in place) or the story has other chapters.
 */
export function openings<T extends string>(
  chapters: () => ReadonlyArray<{ id: string; opens?: T }>,
  order: () => readonly StoryQuest[],
  done: () => readonly string[],
): (what: T) => boolean {
  let of: readonly StoryQuest[] | null = null
  let by: readonly string[] | null = null
  let many = 0
  const open = new Set<T>()
  return (what) => {
    const now = order()
    const list = done()
    if (now !== of || list !== by || list.length !== many) {
      of = now
      by = list
      many = list.length
      open.clear()
      for (const c of chapters()) if (c.opens && chapterDone(now, c.id, list)) open.add(c.opens)
    }
    return open.has(what)
  }
}
