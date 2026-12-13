import type { Phase, TickContext } from '../types'
import type { Dispose } from '../util/disposables'
import { createLogger } from '../util/log'

export interface SystemDef {
  id: string
  phase: Phase
  /** Lower runs first. Engine systems use ±1000. */
  priority?: number
  /** Only while the island is being played: paused while the player is in a room (villagers walking,
   * bugs, fish, growing things — the island waits, as it is, until you come back). */
  outdoors?: boolean
  run(ctx: TickContext): void
}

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
    const entry: SystemEntry = { ...def, owner, enabled: true, order: this.counter++, ms: 0 }
    this.systems = [...this.systems, entry].sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0) || a.order - b.order)
    this.buckets[def.phase] = [...this.buckets[def.phase], entry].sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0) || a.order - b.order)
    return () => {
      if (!this.systems.includes(entry)) return
      this.systems = this.systems.filter((x) => x !== entry)
      this.buckets[def.phase] = this.buckets[def.phase].filter((x) => x !== entry)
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

  list(): ReadonlyArray<Readonly<SystemEntry>> {
    return this.systems
  }
}
