/**
 * Neighbours' stories, the pure part (tested in tests/plugins/stories/stories.test.ts): an arc is three chapters, a
 * chapter is a talk with a choice, one thing to do (in any of a few ways) and the talk that closes
 * it. Nothing here knows about the world, the screen or the date. What was answered is kept and
 * never closes anything: the next step is there whatever was said, and whenever one comes back.
 */

export const FITS = ['good', 'neutral', 'bad'] as const
export type Fit = (typeof FITS)[number]
export const ENDINGS = ['a', 'b'] as const
export type Ending = (typeof ENDINGS)[number]

/** One way to do what a chapter asks; which one was done may decide how the story ends. */
export interface Way {
  /** bring something · come to a place · do something (a deed) · talk with other neighbours */
  do: 'bring' | 'visit' | 'act' | 'talk'
  /** bring: an item id or a `#tag`. */
  item?: string
  /** visit: a kind of place on the island (`PLACE_KINDS`), or `spot` — their own place. */
  place?: string
  /** act: interactions, by id or by tag (`#core:digs`). */
  ids?: string[]
  /** act: the deed that counts (`cook`, a mod's `mymod:dance`); an interaction unless said. */
  deed?: string
  /** act: what the deed must be, as `api.deeds.fits` reads it (`{ dish: 'kitchen:soup' }`). */
  params?: Record<string, unknown>
  count: number
  /** Only for friends with this many hearts: an easier way, never the only one. */
  minHearts?: number
  ending?: Ending
}

export interface ArcState {
  /** Chapters finished. */
  done: number
  /** The current chapter's first talk was had: there is something to do. */
  started: boolean
  /** Progress of each way of the current chapter. */
  progress: number[]
  /** Neighbours already asked in the current chapter. */
  talked: string[]
  /** How each chapter's question was answered (chapter id → kind). */
  answers: Record<string, Fit>
  /** How the story ended (after the last chapter). */
  ending?: Ending
}

export const freshArc = (): ArcState => ({ done: 0, started: false, progress: [], talked: [], answers: {} })

/** The state as saved, with whatever is missing or broken put right. */
export function loadArc(raw: unknown, chapters: number): ArcState {
  const d = (raw ?? {}) as Partial<ArcState>
  const out = freshArc()
  out.done = Number.isInteger(d.done) ? Math.max(0, Math.min(chapters, d.done!)) : 0
  out.started = out.done < chapters && d.started === true
  if (Array.isArray(d.progress)) out.progress = d.progress.map((n) => (typeof n === 'number' && n > 0 ? n : 0))
  if (Array.isArray(d.talked)) out.talked = d.talked.filter((x): x is string => typeof x === 'string')
  for (const [k, v] of Object.entries(d.answers ?? {})) if ((FITS as readonly string[]).includes(v)) out.answers[k] = v
  // an arc that is over has an ending
  if (out.done >= chapters) out.ending = d.ending === 'b' ? 'b' : 'a'
  return out
}

/** The first talk was had. Returns how it was answered if that counts now (null: it was answered before). */
export function begin(s: ArcState, chapter: string, fit: Fit): Fit | null {
  s.started = true
  s.progress = []
  s.talked = []
  if (s.answers[chapter]) return null
  s.answers[chapter] = fit
  return fit
}

/** Something counted happened: every open way it fits goes on. True if anything changed. */
export function advance(s: ArcState, ways: readonly Way[], kind: Way['do'], by: number, fits: (w: Way) => boolean = () => true): boolean {
  if (!s.started) return false
  let changed = false
  ways.forEach((w, i) => {
    if (w.do !== kind || !fits(w)) return
    const was = s.progress[i] ?? 0
    const now = Math.min(w.count, was + by)
    if (now === was) return
    while (s.progress.length < i) s.progress.push(0)
    s.progress[i] = now
    changed = true
  })
  return changed
}

/** Talked with a neighbour: counts once for each of them. */
export function talkedWith(s: ArcState, ways: readonly Way[], id: string): boolean {
  if (!s.started || s.talked.includes(id) || !ways.some((w) => w.do === 'talk')) return false
  s.talked.push(id)
  return advance(s, ways, 'talk', 1)
}

/** What there is to know about the moment to say whether a way is done. */
export interface Circumstances {
  hearts: number
  /** How much of an item (or a tag) the player has on them. */
  have(item: string): number
  /** Other neighbours there are to ask. */
  neighbours: number
  /** Is there such a place on this island? (Without one, coming there counts as done.) */
  reachable(place: string): boolean
}

/** Is this way open to the player? */
export const isOpen = (w: Way, hearts: number) => hearts >= (w.minHearts ?? 0)

/** How much of a way is done, and how much there is to do (never more than the island has). */
export function progressOf(s: ArcState, w: Way, i: number, c: Circumstances): { have: number; need: number } {
  const done = s.progress[i] ?? 0
  if (w.do === 'bring') return { have: Math.min(w.count, c.have(w.item ?? '')), need: w.count }
  if (w.do === 'talk') return { have: done, need: Math.min(w.count, c.neighbours) }
  if (w.do === 'visit' && !w.ending && !c.reachable(w.place ?? '')) return { have: 1, need: 1 }
  return { have: done, need: w.count }
}

/** Is any open way done? The same test as `waysDone`, without making the list (asked every frame by the map). */
export function anyWayDone(s: ArcState, ways: readonly Way[], c: Circumstances): boolean {
  if (!s.started) return false
  for (let i = 0; i < ways.length; i++) {
    const w = ways[i]!
    if (!isOpen(w, c.hearts)) continue
    const done = s.progress[i] ?? 0
    if (
      w.do === 'bring'
        ? c.have(w.item ?? '') >= w.count
        : w.do === 'talk'
          ? done >= Math.min(w.count, c.neighbours)
          : w.do === 'visit' && !w.ending && !c.reachable(w.place ?? '')
            ? true
            : done >= w.count
    )
      return true
  }
  return false
}

/** Ways that are done: any of them closes the chapter, the player picks which. */
export function waysDone(s: ArcState, ways: readonly Way[], c: Circumstances): number[] {
  if (!s.started) return []
  const out: number[] = []
  ways.forEach((w, i) => {
    if (!isOpen(w, c.hearts)) return
    const p = progressOf(s, w, i, c)
    if (p.have >= p.need) out.push(i)
  })
  return out
}

/** The chapter is closed by a way. Returns the ending if this was the last one. */
export function close(s: ArcState, chapters: number, way: Way | undefined): Ending | null {
  if (!s.started || s.done >= chapters) return null
  s.done++
  s.started = false
  s.progress = []
  s.talked = []
  if (s.done < chapters) return null
  return (s.ending = way?.ending ?? 'a')
}
