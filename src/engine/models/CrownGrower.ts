import { createLogger } from '../util/log'
import type { CrownRequest, CrownResponse } from './crown.worker'
import { growCrown, type CrownJob, type GrownCrown } from './crownJob'
// Inlined as a blob so the game also runs from a single HTML file opened via file://.
import CrownWorker from './crown.worker?worker&inline'

const log = createLogger('models')

/**
 * Grows crowns beside the game: a tree of a new kind takes tens of milliseconds, a visible hitch when it comes into
 * view. On the main thread only where there are no workers, or theirs has failed.
 */
export class CrownGrower {
  private worker: Worker | null = null
  private tried = false
  private nextId = 1
  private waiting = new Map<number, { job: CrownJob; done: (g: GrownCrown) => void; failed: (e: unknown) => void }>()

  grow(job: CrownJob): Promise<GrownCrown> {
    const worker = this.start()
    if (!worker) return Promise.resolve().then(() => growCrown(job))
    const id = this.nextId++
    return new Promise((done, failed) => {
      this.waiting.set(id, { job, done, failed })
      worker.postMessage({ id, job } satisfies CrownRequest)
    })
  }

  private start(): Worker | null {
    if (this.tried || typeof Worker === 'undefined') return this.worker
    this.tried = true
    try {
      const w = new CrownWorker()
      w.onmessage = ({ data: { id, grown, error } }: MessageEvent<CrownResponse>) => {
        const asked = this.waiting.get(id)
        this.waiting.delete(id)
        if (grown) asked?.done(grown)
        else asked?.failed(new Error(error))
      }
      w.onerror = (e) => {
        log.warn('crown worker stopped, growing crowns on the main thread:', e.message)
        this.stop()
      }
      this.worker = w
    } catch (e) {
      log.warn('workers unavailable, growing crowns on the main thread:', e)
    }
    return this.worker
  }

  /** Whoever waits gets their crown all the same. */
  private stop(): void {
    this.worker?.terminate()
    this.worker = null
    const left = [...this.waiting.values()]
    this.waiting.clear()
    for (const { job, done, failed } of left) {
      try {
        done(growCrown(job))
      } catch (e) {
        failed(e)
      }
    }
  }

  dispose(): void {
    this.worker?.terminate()
    this.worker = null
    this.waiting.clear()
  }
}
