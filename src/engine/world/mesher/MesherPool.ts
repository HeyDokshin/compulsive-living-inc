import type { BlockTable, MeshOutput } from './mesher'
import { runMeshJob, type MeshJob } from './meshJob'
import type { MeshJobInput, MeshRequest, MeshResponse } from './mesher.worker'
// Inlined as a blob so the game also runs from a single HTML file opened via file://.
import MesherWorker from './mesher.worker?worker&inline'

/** A job taken back from a worker that showed no progress for too long: the worker is replaced and the job is sent again. Not a failure of the chunk. */
export class MesherStalled extends Error {
  constructor() {
    super('mesher worker stopped responding')
  }
}

interface Pending {
  worker: Worker
  resolve(out: MeshOutput): void
  reject(err: Error): void
}

/** Round-robin pool of mesher workers. Falls back to the main thread where workers are unavailable. */
export class MesherPool {
  private workers: Worker[] = []
  private pending = new Map<number, Pending>()
  private busy = new Map<Worker, number>()
  private tableVer = new Map<Worker, number>()
  private nextId = 1

  constructor(size = Math.max(1, Math.min(4, (globalThis.navigator?.hardwareConcurrency ?? 2) - 1))) {
    if (typeof Worker === 'undefined') return
    for (let i = 0; i < size; i++) {
      let w: Worker
      try {
        w = new MesherWorker()
      } catch (e) {
        // Some browsers refuse workers on file:// pages: mesh on the main thread instead.
        console.warn('[mesher] workers unavailable, meshing on the main thread', e)
        break
      }
      w.onmessage = (e: MessageEvent<MeshResponse>) => this.onResult(w, e.data)
      w.onerror = (e) => this.retire(w, new Error('mesher worker crashed: ' + e.message))
      w.onmessageerror = () => this.retire(w, new Error('unreadable mesher response'))
      this.workers.push(w)
      this.busy.set(w, 0)
    }
  }

  /** Jobs currently being meshed. */
  get inFlight(): number {
    return this.pending.size
  }

  get capacity(): number {
    return Math.max(2, this.workers.length * 2)
  }

  stats(): { workers: number; inFlight: number; capacity: number } {
    return { workers: this.workers.length, inFlight: this.pending.size, capacity: this.capacity }
  }

  mesh(input: MeshJobInput, version?: number, table?: BlockTable): Promise<MeshOutput> {
    if (!this.workers.length) {
      const resolved = input.table ? input : { ...input, table }
      return Promise.resolve().then(() => runMeshJob(resolved as MeshJob))
    }
    const id = this.nextId++
    let worker = this.workers[0]!
    let minBusy = this.busy.get(worker) ?? 0
    for (let i = 1; i < this.workers.length; i++) {
      const w = this.workers[i]!
      const b = this.busy.get(w) ?? 0
      if (b < minBusy) {
        worker = w
        minBusy = b
      }
    }
    this.busy.set(worker, minBusy + 1)
    return new Promise((resolve, reject) => {
      this.pending.set(id, { worker, resolve, reject })
      try {
        if (version !== undefined && table && this.tableVer.get(worker) !== version) {
          worker.postMessage({ kind: 'table', table: cloneTable(table) } satisfies MeshRequest)
          this.tableVer.set(worker, version)
        }
        const transfer: ArrayBuffer[] = [input.vol.buffer as ArrayBuffer]
        if (input.mode === 'round' && input.hills) {
          const buf = input.hills.heights.buffer as ArrayBuffer
          if (buf !== transfer[0]) transfer.push(buf)
        }
        worker.postMessage({ kind: 'mesh', id, input } satisfies MeshRequest, transfer)
      } catch (e) {
        this.retire(worker, e instanceof Error ? e : new Error(String(e)))
      }
    })
  }

  /** Called only after the loading screen has measured a sustained lack of progress. */
  recoverStalled(): void {
    for (const worker of new Set([...this.pending.values()].map((job) => job.worker))) this.retire(worker, new MesherStalled())
  }

  private retire(worker: Worker, reason: Error) {
    this.workers = this.workers.filter((w) => w !== worker)
    this.busy.delete(worker)
    this.tableVer.delete(worker)
    worker.terminate()
    for (const [id, p] of this.pending) {
      if (p.worker !== worker) continue
      this.pending.delete(id)
      p.reject(reason)
    }
  }

  dispose(): void {
    for (const w of this.workers) w.terminate()
    this.workers = []
    this.busy.clear()
    this.tableVer.clear()
    for (const p of this.pending.values()) p.reject(new Error('mesher disposed'))
    this.pending.clear()
  }

  private onResult(worker: Worker, res: MeshResponse): void {
    this.busy.set(worker, Math.max(0, (this.busy.get(worker) ?? 1) - 1))
    const p = this.pending.get(res.id)
    if (!p) return
    this.pending.delete(res.id)
    if (res.output) p.resolve(res.output)
    else p.reject(new Error(res.error ?? 'mesher failed'))
  }
}

function cloneTable(t: BlockTable): BlockTable {
  return {
    kind: t.kind.slice(),
    tiles: t.tiles.slice(),
    liquid: t.liquid?.slice(),
    tint: t.tint?.slice(),
    topColor: t.topColor?.slice(),
    sideColor: t.sideColor?.slice(),
    detailTop: t.detailTop?.slice(),
    detailSide: t.detailSide?.slice(),
  }
}
