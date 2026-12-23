/**
 * What a frame costs the GPU, by pass: a timer query (`EXT_disjoint_timer_query_webgl2`) around each run of one
 * pass, answered by the GPU a few frames later and never waited for. Only one such query can be open at a time,
 * so the passes are timed one after another: entering a pass closes the query of the pass before. No three.js
 * here: it talks to the few GL calls it needs, so a test can stand in for the GPU.
 */
export interface TimerGl {
  readonly QUERY_RESULT_AVAILABLE: number
  readonly QUERY_RESULT: number
  getExtension(name: string): { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null
  createQuery(): unknown
  deleteQuery(query: never): void
  beginQuery(target: number, query: never): void
  endQuery(target: number): void
  getQueryParameter(query: never, what: number): unknown
  getParameter(what: number): unknown
}

/** The frames measured (each list has one number a frame, in milliseconds). */
export interface PassTimes {
  frames: number
  total: number[]
  /** By pass, in the order of the passes. */
  passes: number[][]
}

/** Runs of passes timed in one frame; what comes after goes to the last of them. */
const MAX_RUNS = 48
/** Frames whose answers may be awaited at once; while that many are out, new frames are not timed. */
const MAX_PENDING = 8
/** Frames the running mean (`meanMs`) is taken over. */
const MEAN_OVER = 40

interface Frame {
  queries: unknown[]
  passes: Int8Array
  count: number
}

export class PassTimer {
  private ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null = null
  private looked = false
  private on = false
  /** Queries not in use. */
  private pool: unknown[] = []
  private spare: Frame[] = []
  private pending: Frame[] = []
  private cur: Frame | null = null
  private active = -1
  private opened = false
  /** The latest frames, round a ring: the whole frame, and each pass. */
  private total: Float64Array
  private byPass: Float64Array
  private sum: Float64Array
  private n = 0
  private head = 0

  constructor(
    private gl: TimerGl,
    private passCount: number,
    private keep = 600,
  ) {
    this.total = new Float64Array(keep)
    this.byPass = new Float64Array(keep * passCount)
    this.sum = new Float64Array(passCount)
  }

  /** Can this browser time the GPU? (known once measuring was started) */
  get supported(): boolean {
    return !!this.ext
  }

  /** Measuring, but no frame has been answered yet. */
  get waiting(): boolean {
    return this.on && !!this.ext && this.n === 0
  }

  /** The GPU's milliseconds a frame over the latest frames answered (0 if none). */
  get meanMs(): number {
    const count = Math.min(this.n, MEAN_OVER)
    if (!count) return 0
    let sum = 0
    for (let i = 1; i <= count; i++) sum += this.total[(this.head - i + this.keep) % this.keep]!
    return sum / count
  }

  /** The latest frame answered (0 if none). */
  get lastMs(): number {
    return this.n ? this.total[(this.head - 1 + this.keep) % this.keep]! : 0
  }

  start(): void {
    if (!this.looked) {
      this.looked = true
      this.ext = this.gl.getExtension('EXT_disjoint_timer_query_webgl2')
    }
    this.on = true
  }

  /**
   * Stop measuring. Nothing is read and nothing waited for: the query that is open is closed, and every query,
   * answered or not, is deleted.
   */
  stop(): void {
    if (!this.on) return
    this.on = false
    this.close()
    if (this.cur) this.pending.push(this.cur)
    this.cur = null
    for (const f of this.pending) this.recycle(f)
    this.pending.length = 0
    for (const q of this.pool) this.gl.deleteQuery(q as never)
    this.pool.length = 0
    this.n = 0
    this.head = 0
  }

  /** Forget the frames measured so far, and those not answered yet. */
  restart(): void {
    for (const f of this.pending) this.recycle(f)
    this.pending.length = 0
    this.n = 0
    this.head = 0
  }

  /** A frame's drawing starts, in `pass`. */
  begin(pass: number): void {
    if (!this.on || !this.ext || this.cur) return
    // answers that do not come (a driver that never gives them) must not pile queries up
    if (this.pending.length >= MAX_PENDING) return
    const f = this.spare.pop() ?? { queries: [], passes: new Int8Array(MAX_RUNS), count: 0 }
    f.count = 0
    this.cur = f
    this.open(pass)
  }

  /** `pass` is drawn from here. */
  pass(pass: number): void {
    const f = this.cur
    if (!f || pass === this.active || f.count >= MAX_RUNS) return
    this.close()
    this.open(pass)
  }

  /** The frame is drawn. Takes the answers that have come, without waiting for the rest. */
  end(): void {
    if (!this.on || !this.ext) return
    if (this.cur) {
      this.close()
      this.pending.push(this.cur)
      this.cur = null
    }
    if (!this.pending.length) return
    const gl = this.gl
    // something else took the GPU in between (a tab switch, a mode change): what was being timed means nothing
    if (gl.getParameter(this.ext.GPU_DISJOINT_EXT)) {
      for (const f of this.pending) this.recycle(f)
      this.pending.length = 0
      return
    }
    while (this.pending.length) {
      const f = this.pending[0]!
      // queries are answered in order: the frame is whole once its last one is
      if (f.count && !gl.getQueryParameter(f.queries[f.count - 1] as never, gl.QUERY_RESULT_AVAILABLE)) break
      this.sum.fill(0)
      let total = 0
      for (let i = 0; i < f.count; i++) {
        const ms = Number(gl.getQueryParameter(f.queries[i] as never, gl.QUERY_RESULT)) * 1e-6
        this.sum[f.passes[i]!]! += ms
        total += ms
      }
      this.total[this.head] = total
      this.byPass.set(this.sum, this.head * this.passCount)
      this.head = (this.head + 1) % this.keep
      if (this.n < this.keep) this.n++
      this.pending.shift()
      this.recycle(f)
    }
  }

  /** The frames measured so far (new lists: for the `profile` command and tests, not for every frame). */
  read(): PassTimes {
    const total: number[] = []
    const passes: number[][] = []
    for (let p = 0; p < this.passCount; p++) passes.push([])
    for (let k = this.n; k >= 1; k--) {
      const at = (this.head - k + this.keep) % this.keep
      total.push(this.total[at]!)
      for (let p = 0; p < this.passCount; p++) passes[p]!.push(this.byPass[at * this.passCount + p]!)
    }
    return { frames: this.n, total, passes }
  }

  private open(pass: number): void {
    const f = this.cur!
    const q = this.pool.pop() ?? this.gl.createQuery()
    this.active = pass
    if (!q) return
    this.gl.beginQuery(this.ext!.TIME_ELAPSED_EXT, q as never)
    this.opened = true
    f.queries[f.count] = q
    f.passes[f.count] = pass
    f.count++
  }

  private close(): void {
    if (this.opened) this.gl.endQuery(this.ext!.TIME_ELAPSED_EXT)
    this.opened = false
    this.active = -1
  }

  /** The frame's queries go back to be used again (while measuring) or are deleted (when stopped). */
  private recycle(f: Frame): void {
    for (let i = 0; i < f.count; i++) {
      if (this.on) this.pool.push(f.queries[i])
      else this.gl.deleteQuery(f.queries[i] as never)
    }
    f.count = 0
    this.spare.push(f)
  }
}
