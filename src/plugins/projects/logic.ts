/**
 * Community projects, the pure part (tested in tests/plugins/projects/projects.test.ts): a stage asks for so much
 * help, of any of a few kinds and in any mix. A filled stage is kept at once; it is built and
 * celebrated (`shown`) later, when the player is out on the island.
 */

import { Laid, Site } from './site'
export interface Cell {
  x: number
  z: number
}

/** One kind of help. `per`: units of the thing in one portion (bells: 100); `worth`: what a portion counts for. */
export interface Accept {
  do: 'item' | 'bells' | 'talk'
  /** item: an item id or a `#tag`. */
  item?: string
  /** Text key to call it by (a tag has no name of its own). */
  label?: string
  per: number
  worth: number
}

export interface StageRules {
  need: number
  accepts: Accept[]
}

export interface ProjectState {
  started: boolean
  /** Stages filled; stages built and celebrated (`shown` ≤ `stage`); stages Капа has told of (`told` ≤ `shown`). */
  stage: number
  shown: number
  told: number
  /** Help given towards the current stage, and the neighbours who gave a hand in it. */
  given: number
  helpers: string[]
  route: Cell[]
  site?: Site
  deck?: Laid[]
  blocked?: boolean
}

export const freshProject = (): ProjectState => ({ started: false, stage: 0, shown: 0, told: 0, given: 0, helpers: [], route: [] })

function nextStage(s: ProjectState): void {
  s.stage++
  s.given = 0
  s.helpers = []
}

/** Projects as saved before a trail's planks could be taken up: they all lie. */
export const noneLifted = (projects: Record<string, ProjectState>): Record<string, ProjectState> =>
  Object.fromEntries(Object.entries(projects).map(([id, s]) => [id, s.deck ? { ...s, deck: s.deck.map((c) => ({ ...c, lifted: false })) } : s]))

/** Projects as saved before it was kept what has been told: nothing is told of what stands. */
export const allTold = (projects: Record<string, ProjectState>): Record<string, ProjectState> =>
  Object.fromEntries(Object.entries(projects).map(([id, s]) => [id, { ...s, told: s.shown }]))

/** The state as saved, put right; `needs`: what each stage asks for now. */
export function loadProject(raw: unknown, needs: readonly number[]): ProjectState {
  const d = (raw ?? {}) as Partial<ProjectState>
  const within = (n: unknown, max: number) => (Number.isInteger(n) ? Math.max(0, Math.min(max, n as number)) : 0)
  const s = freshProject()
  if (d.deck) s.deck = Laid.array().safeParse(d.deck).data
  if (d.site) s.site = Site.safeParse(d.site).data
  s.started = d.started === true
  s.stage = within(d.stage, needs.length)
  s.shown = within(d.shown, s.stage)
  s.told = within(d.told, s.shown)
  if (Array.isArray(d.route)) s.route = d.route.filter((c) => Number.isInteger(c?.x) && Number.isInteger(c?.z)).map((c) => ({ x: c.x, z: c.z }))
  if (s.stage >= needs.length) return s
  if (typeof d.given === 'number' && d.given > 0) s.given = d.given
  if (Array.isArray(d.helpers)) s.helpers = [...new Set(d.helpers.filter((x) => typeof x === 'string'))]
  // the goal became smaller than what was given already
  if (s.given >= needs[s.stage]!) nextStage(s)
  return s
}

/** Portions worth taking now: never more than the stage still needs. */
export function portions(s: ProjectState, stage: StageRules, a: Accept, available: number): number {
  if (!s.started) return 0
  return Math.max(0, Math.min(Math.floor(available / a.per), Math.ceil((stage.need - s.given) / a.worth)))
}

/** Help given. True when this filled the stage. */
export function contribute(s: ProjectState, stage: StageRules, a: Accept, n: number): boolean {
  if (!s.started || n <= 0) return false
  s.given += n * a.worth
  if (s.given < stage.need) return false
  nextStage(s)
  return true
}

/** A neighbour lends a hand, once per stage; null: it doesn't count. */
export function helpedBy(s: ProjectState, stage: StageRules, id: string): 'counted' | 'filled' | null {
  const a = stage.accepts.find((x) => x.do === 'talk')
  if (!a || !s.started || s.helpers.includes(id)) return null
  s.helpers = [...s.helpers, id]
  return contribute(s, stage, a, 1) ? 'filled' : 'counted'
}

/** The stage to build and celebrate next (null: all that is filled was shown). */
export const nextToShow = (s: ProjectState): number | null => (s.shown < s.stage ? s.shown : null)
