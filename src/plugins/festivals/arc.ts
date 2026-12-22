/**
 * A festival's story, the pure part (tested in tests/plugins/festivals/festivals.test.ts): steps in three parts —
 * preparation, the evening, the aftermath — played one after another, optional activities beside
 * them, and the saved state of one festival. Nothing here knows the calendar, the world or the
 * screen: the plugin says which year's festival begins and how (live, or from memory in the museum).
 */

export type Part = 'prep' | 'evening' | 'after'
export const PARTS: readonly Part[] = ['prep', 'evening', 'after']

export interface Tracked {
  track: string
  params?: Record<string, unknown>
  count: number
}

export interface StepDef extends Tracked {
  id: string
  arc: string
  part: Part
  order: number
  /** What counts: deliver {tag|item} · craft {recipe?} · talk (different neighbours) · guest (talk to the guest) · light (things set out and done by hand) · catch (things adrift caught with a net) · collect {tag?} (fish, bugs caught) · cook {dish?} · visit {place} · morning (a new day). */
  track: string
  /** Not needed for the story: an activity of the evening. */
  optional?: boolean
  /** From memory: what replaces it (`track`, `params`, `count`), when the plaza, the guest or the evening is needed. */
  memory?: Tracked
}

export interface ArcState {
  /** The year this festival was last begun, and how: live or from memory. */
  year: number
  mode: 'live' | 'memory' | null
  done: string[]
  progress: Record<string, number>
  talked: string[]
  /** Parts whose reward is still to be given (pockets were full), as `<year>:<part>`; scenes still to play. */
  owed: string[]
  scenes: string[]
  /** Years finished (for the archive). */
  finished: number[]
}

export const freshArc = (): ArcState => ({ year: 0, mode: null, done: [], progress: {}, talked: [], owed: [], scenes: [], finished: [] })

const rank = (p: Part) => PARTS.indexOf(p)

/** The arc's steps in the order they're played: by part (prep, evening, after), then by their order in it. */
export function stepOrder<S extends StepDef>(steps: readonly S[], arc: string): S[] {
  return steps.filter((s) => s.arc === arc).sort((a, b) => rank(a.part) - rank(b.part) || a.order - b.order || (a.id < b.id ? -1 : 1))
}

/** The step to do now: the first required one not done (null: not begun, or all done). */
export function activeStep<S extends StepDef>(order: readonly S[], s: Pick<ArcState, 'mode' | 'done'>): S | null {
  if (!s.mode) return null
  return order.find((x) => !x.optional && !s.done.includes(x.id)) ?? null
}

/**
 * Activities one may do now: the optional steps, not done, of the part being played — and of the
 * part just played until the next one's first step is done (the evening's activities last until
 * the morning after, though its story is told).
 */
export function openActivities<S extends StepDef>(order: readonly S[], s: Pick<ArcState, 'mode' | 'done'>): S[] {
  const active = activeStep(order, s)
  if (!active) return []
  const now = rank(active.part)
  const fresh = !order.some((x) => !x.optional && x.part === active.part && s.done.includes(x.id))
  return order.filter((x) => x.optional && !s.done.includes(x.id) && (rank(x.part) === now || (fresh && rank(x.part) === now - 1)))
}

/** What the step counts: its `memory` variant when the festival is played from memory. */
export function tracked(step: StepDef, s: Pick<ArcState, 'mode'>): { track: string; params: Record<string, unknown>; count: number } {
  const t = s.mode === 'memory' && step.memory ? step.memory : step
  return { track: t.track, params: t.params ?? {}, count: t.count }
}

/** Is there a step to move on by this: the active one, or an open activity? */
export function counts(order: readonly StepDef[], s: ArcState, track: string): boolean {
  const active = activeStep(order, s)
  if (!active) return false
  if (tracked(active, s).track === track) return true
  for (const step of openActivities(order, s)) if (tracked(step, s).track === track) return true
  return false
}

/**
 * Move on the active step, or else an open activity, that counts this (`track` and a matching
 * `params`) and may be done now (`open`: the plugin knows whether the evening has come). Returns
 * the step when this finished it (the caller completes it).
 */
export function bump<S extends StepDef>(
  order: readonly S[],
  s: ArcState,
  track: string,
  by: number,
  match: (params: Record<string, unknown>) => boolean = () => true,
  open: (step: S) => boolean = () => true,
): S | null {
  if (by <= 0) return null
  const active = activeStep(order, s)
  if (!active) return null
  for (const step of [active, ...openActivities(order, s)]) {
    const t = tracked(step, s)
    if (t.track !== track || !open(step) || !match(t.params)) continue
    s.progress[step.id] = Math.min(t.count, (s.progress[step.id] ?? 0) + by)
    return s.progress[step.id]! >= t.count ? step : null
  }
  return null
}

/** Mark a step done; the next story step starts from scratch (neighbours asked anew). */
export function complete(s: ArcState, step: StepDef): void {
  if (s.done.includes(step.id)) return
  s.done.push(step.id)
  delete s.progress[step.id]
  if (!step.optional) s.talked = []
}

/** Every required step of the part is done. */
export function partDone(order: readonly StepDef[], part: Part, done: readonly string[]): boolean {
  const steps = order.filter((x) => x.part === part && !x.optional)
  return steps.length > 0 && steps.every((x) => done.includes(x.id))
}

/**
 * The festival of `year` begins, live or from memory. A new year — or memory after a live one was
 * missed — starts from scratch; the same year again changes nothing, and neither does a year that
 * was finished (the date set back). What is owed and what was finished stays.
 */
export function begin(s: ArcState, year: number, mode: 'live' | 'memory'): void {
  if (s.finished.includes(year)) return
  if (s.year === year && s.mode && !(s.mode === 'live' && mode === 'memory')) return
  s.year = year
  s.mode = mode
  s.done = []
  s.progress = {}
  s.talked = []
}

/** That year's festival was not played to the end (the caller knows that it is over). */
export function missed(order: readonly StepDef[], s: ArcState, year: number): boolean {
  if (s.finished.includes(year)) return false
  return s.year !== year || !s.mode || order.some((x) => !x.optional && !s.done.includes(x.id))
}

/** A saved state brought up to date: unknown fields filled, lists de-duplicated. */
export function loadArc(d: Partial<ArcState> | null | undefined): ArcState {
  const strings = (a: unknown) => (Array.isArray(a) ? [...new Set(a.filter((x): x is string => typeof x === 'string'))] : [])
  const numbers = (a: unknown) => (Array.isArray(a) ? [...new Set(a.filter((x): x is number => typeof x === 'number'))] : [])
  const progress: Record<string, number> = {}
  if (d?.progress && typeof d.progress === 'object') for (const [k, v] of Object.entries(d.progress)) if (typeof v === 'number') progress[k] = v
  return {
    year: typeof d?.year === 'number' ? d.year : 0,
    mode: d?.mode === 'live' || d?.mode === 'memory' ? d.mode : null,
    done: strings(d?.done),
    progress,
    talked: strings(d?.talked),
    owed: strings(d?.owed),
    scenes: strings(d?.scenes),
    finished: numbers(d?.finished),
  }
}
