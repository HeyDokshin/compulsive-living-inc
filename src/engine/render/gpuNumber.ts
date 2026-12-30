/**
 * One number the GPU worked out, told to the page with neither of them waiting for the other.
 *
 * Pixels can't be had so: `getBufferSubData` is a question to the GPU's process, answered only when that has done all
 * it was sent before, a fence or not. With frames always queued (a screen faster than the video card, another program on
 * it) that is the whole queue: 60–180 ms in play, over a second at worst. What does come back by itself, and lies ready
 * to be read, is the answer of an occlusion query: was anything drawn or not. So the number is asked for bit by bit:
 * one query for each, around a draw that puts something down only where that bit is set (`ask`), and it is put together
 * in a later frame, once all the answers are in (`take`). No three.js: tested against a fake context.
 */

/** The parts of WebGL2 this uses. */
export type QueryGl = Pick<
  WebGL2RenderingContext,
  | 'createQuery'
  | 'deleteQuery'
  | 'beginQuery'
  | 'endQuery'
  | 'getQueryParameter'
  | 'isContextLost'
  | 'flush'
  | 'ANY_SAMPLES_PASSED'
  | 'QUERY_RESULT_AVAILABLE'
  | 'QUERY_RESULT'
>

/** A way to be told a number by the GPU (`GpuNumber` by queries, `GpuPixel` as a pixel). */
export interface NumberFromGpu<Gl> {
  /** A number is on its way: nothing new can be asked for until it is taken. */
  readonly pending: boolean
  /** Ask for a number `draw` tells the GPU to draw. False where that can't be done. */
  ask(gl: Gl, draw: (bit: number) => void): boolean
  /** The number asked for last, once it has come (else null). */
  take(): number | null
  /** What was asked for is no longer wanted: it is never handed over, and the next may be asked for at once. */
  cancel(): void
  dispose(): void
}

/**
 * Can a query hang the page for good here? In WebKit it can: `endQuery` makes an object while it holds the lock the
 * garbage collector needs, and when that object is the one that sets the collector off, both wait for ever (seen on
 * iOS 27.3, at one start of the game in ten or twenty). Every browser on an iPhone is WebKit; Chrome only says it is.
 */
export function queriesHang(userAgent = navigator.userAgent): boolean {
  return /AppleWebKit\//.test(userAgent) && !/Chrome\//.test(userAgent)
}

export class GpuNumber implements NumberFromGpu<QueryGl> {
  private gl: QueryGl | null = null
  /** The lowest bit first. */
  private readonly queries: WebGLQuery[] = []
  /** A number is on its way: nothing new can be asked for until it is taken. */
  pending = false

  constructor(readonly bits: number) {}

  /** Ask for a number: `draw(bit)` draws something where that bit of it is set, nothing where it is not. False where that can't be done. */
  ask(gl: QueryGl, draw: (bit: number) => void): boolean {
    if (this.pending) return false
    if (this.gl !== gl) {
      this.free()
      this.gl = gl
    }
    while (this.queries.length < this.bits) {
      const q = gl.createQuery()
      if (!q) return false
      this.queries.push(q)
    }
    for (let bit = 0; bit < this.bits; bit++) {
      gl.beginQuery(gl.ANY_SAMPLES_PASSED, this.queries[bit]!)
      draw(bit)
      gl.endQuery(gl.ANY_SAMPLES_PASSED)
    }
    // without a flush the answers may never come
    gl.flush()
    this.pending = true
    return true
  }

  /** The number asked for last, once all its answers are in (else null). */
  take(): number | null {
    const gl = this.gl
    if (!gl || !this.pending) return null
    if (gl.isContextLost()) {
      // the queries went with it
      this.queries.length = 0
      this.pending = false
      return null
    }
    // (they come in the order they were asked: while the last is not there, one look a frame is enough)
    for (let bit = this.bits - 1; bit >= 0; bit--) if (!gl.getQueryParameter(this.queries[bit]!, gl.QUERY_RESULT_AVAILABLE)) return null
    let n = 0
    for (let bit = 0; bit < this.bits; bit++) if (gl.getQueryParameter(this.queries[bit]!, gl.QUERY_RESULT)) n |= 1 << bit
    this.pending = false
    return n
  }

  /** What was asked for is no longer wanted: it is never handed over, and the next may be asked for at once. */
  cancel(): void {
    // (new queries for the next: an answer still on its way can't be taken for its)
    if (this.pending) this.free()
  }

  private free(): void {
    for (const q of this.queries) this.gl?.deleteQuery(q)
    this.queries.length = 0
    this.pending = false
  }

  dispose(): void {
    this.free()
    this.gl = null
  }
}
