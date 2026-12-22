import type { Phase, TickContext } from '../types'
import type { Dispose } from '../util/disposables'
import { createLogger } from '../util/log'

export interface SystemDef {
  id: string
  phase: Phase
  /**
   * Systems of the same phase that run before this one, by id (`characters:biped`). One that is not there (its
   * plugin is off) asks for nothing. Without `after` and `before`, systems run in the order they were added.
   */
  after?: readonly string[]
  /** Systems of the same phase that run after this one, by id. */
  before?: readonly string[]
  /** The engine's own, around everybody else's: lower runs first (±1000). Plugins say `after` and `before`. */
  priority?: number
  /** Only while the island is being played: paused while the player is in a room (villagers walking,
   * bugs, fish, growing things — the island waits, as it is, until you come back). */
  outdoors?: boolean
  run(ctx: TickContext): void
}

/** A system as a plugin adds one. */
export type PluginSystemDef = Omit<SystemDef, 'priority'>

interface SystemEntry extends SystemDef {
  owner: string
  enabled: boolean
  order: number
  /** Milliseconds spent in it since profiling started. */
  ms: number
}

/** What one system cost while profiling. */
export interface SystemCost {
  id: string
  owner: string
  phase: Phase
  /** Average milliseconds per rendered frame. */
  msPerFrame: number
}

const log = createLogger('systems')

/** Ordered systems per phase. A system that throws is disabled (and reported) instead of breaking the loop. */
export class Scheduler {
  private systems: SystemEntry[] = []
  private buckets: Record<Phase, SystemEntry[]> = {
    input: [],
    preUpdate: [],
    update: [],
    postUpdate: [],
    frame: [],
    render: [],
  }
  private counter = 0
  /** Is the player in a room? (outdoor systems wait) */
  indoors: () => boolean = () => false
  /** Timing every system (the `profile` command); off, the loop does no timing at all. */
  private profiling = false
  private profiledFrames = 0

  add(def: SystemDef, owner: string): Dispose {
    if (this.systems.some((s) => s.id === def.id)) throw new Error(`System "${def.id}" already exists`)
    for (const id of [...(def.after ?? []), ...(def.before ?? [])]) {
      const other = this.systems.find((s) => s.id === id)
      if (other && other.phase !== def.phase)
        throw new Error(`System "${def.id}" (${def.phase}) cannot be ordered against "${id}": it runs in another phase (${other.phase})`)
    }
    const entry: SystemEntry = { ...def, owner, enabled: true, order: this.counter++, ms: 0 }
    const bucket = inOrder([...this.buckets[def.phase], entry])
    if (!bucket) throw new Error(`System "${def.id}": its "after" and "before" make a circle with the systems already there`)
    for (const s of this.systems) {
      if (s.phase !== def.phase && (s.after?.includes(def.id) || s.before?.includes(def.id)))
        log.warn(`System "${s.id}" (${s.phase}) is ordered against "${def.id}", which runs in another phase (${def.phase})`)
    }
    this.buckets[def.phase] = bucket
    this.systems = [...this.systems, entry]
    return () => {
      if (!this.systems.includes(entry)) return
      this.systems = this.systems.filter((x) => x !== entry)
      // (taking one away never makes a circle)
      this.buckets[def.phase] = inOrder(this.buckets[def.phase].filter((x) => x !== entry)) ?? []
    }
  }

  run(phase: Phase, ctx: TickContext): void {
    const indoors = this.indoors()
    const timed = this.profiling
    if (timed && phase === 'render') this.profiledFrames++
    const list = this.buckets[phase]
    for (let i = 0; i < list.length; i++) {
      const s = list[i]!
      if (!s.enabled || (indoors && s.outdoors)) continue
      try {
        if (timed) {
          const t0 = performance.now()
          s.run(ctx)
          s.ms += performance.now() - t0
        } else s.run(ctx)
      } catch (e) {
        s.enabled = false
        log.error(`System "${s.id}" (${s.owner}) threw and was disabled:`, e)
        console.error(e)
      }
    }
  }

  setEnabled(id: string, enabled: boolean): boolean {
    const s = this.systems.find((x) => x.id === id)
    if (s) s.enabled = enabled
    return !!s
  }

  /** Start timing every system (from zero). */
  startProfile(): void {
    for (const s of this.systems) s.ms = 0
    this.profiledFrames = 0
    this.profiling = true
  }

  /** Stop timing: what each system cost per frame since `startProfile`, the most expensive first. */
  stopProfile(): { frames: number; systems: SystemCost[] } {
    this.profiling = false
    const frames = Math.max(1, this.profiledFrames)
    const systems = this.systems
      .filter((s) => s.ms > 0)
      .map((s) => ({ id: s.id, owner: s.owner, phase: s.phase, msPerFrame: s.ms / frames }))
      .sort((a, b) => b.msPerFrame - a.msPerFrame)
    return { frames: this.profiledFrames, systems }
  }

  /** Every system, phase by phase, in the order it runs. */
  list(): ReadonlyArray<Readonly<SystemEntry>> {
    return PHASES.flatMap((p) => this.buckets[p])
  }
}

const PHASES: Phase[] = ['input', 'preUpdate', 'update', 'postUpdate', 'frame', 'render']

/**
 * The systems of one phase in the order they run: each after those it names in `after` and before those it names
 * in `before`; otherwise the engine's own by `priority`, then as they were added. Null: the order asked for is a circle.
 */
function inOrder(list: SystemEntry[]): SystemEntry[] | null {
  const byId = new Map(list.map((s) => [s.id, s]))
  /** What must have run before each one. */
  const waits = new Map<SystemEntry, Set<SystemEntry>>(list.map((s) => [s, new Set()]))
  for (const s of list) {
    for (const id of s.after ?? []) {
      const first = byId.get(id)
      if (first && first !== s) waits.get(s)!.add(first)
    }
    for (const id of s.before ?? []) {
      const later = byId.get(id)
      if (later && later !== s) waits.get(later)!.add(s)
    }
  }
  const left = [...list].sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0) || a.order - b.order)
  const out: SystemEntry[] = []
  while (left.length) {
    const i = left.findIndex((s) => waits.get(s)!.size === 0)
    if (i < 0) return null
    const [next] = left.splice(i, 1)
    out.push(next!)
    for (const s of left) waits.get(s)!.delete(next!)
  }
  return out
}
