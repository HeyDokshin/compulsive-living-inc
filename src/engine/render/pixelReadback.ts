/**
 * A few pixels read back from the GPU without stopping the frame for it. Reading is a question the page asks the
 * GPU and waits on: asked in the middle of a frame, the wait is as long as everything drawn so far takes (a whole
 * frame's worth, 16–57 ms measured, and far more when frames queue up). So the pixels are copied into a buffer
 * on the GPU with a fence after them (`request`), and taken out at the start of a later frame, before anything of
 * it is drawn, and only once the fence says the copy is done (`collect`). No three.js: tested against a fake context.
 *
 * A finished copy is not enough when the GPU is behind: the frames drawn since the copy still sit in its queue, and
 * taking the pixels waits behind all of them (63–125 ms measured with the GPU at 20–35 ms a frame). So each frame
 * that awaits a copy ends with a fence of its own (`mark`), and the pixels are taken only when the last of those has
 * passed: nothing is queued, nothing to wait for. A caller that can't go without for ever takes them anyway (`force`).
 */

/** The parts of WebGL2 this uses. */
export type ReadbackGl = Pick<
  WebGL2RenderingContext,
  | 'createBuffer'
  | 'deleteBuffer'
  | 'bindBuffer'
  | 'bufferData'
  | 'readPixels'
  | 'fenceSync'
  | 'clientWaitSync'
  | 'deleteSync'
  | 'getBufferSubData'
  | 'flush'
  | 'PIXEL_PACK_BUFFER'
  | 'STREAM_READ'
  | 'RGBA'
  | 'UNSIGNED_BYTE'
  | 'SYNC_GPU_COMMANDS_COMPLETE'
  | 'TIMEOUT_EXPIRED'
  | 'WAIT_FAILED'
>

export class PixelReadback {
  private readonly pixels: Uint8Array
  private gl: ReadbackGl | null = null
  private buffer: WebGLBuffer | null = null
  private sync: WebGLSync | null = null
  /** A fence after everything the last frame drew (only while a copy is awaited). */
  private tail: WebGLSync | null = null

  constructor(
    private readonly w: number,
    private readonly h: number,
  ) {
    this.pixels = new Uint8Array(w * h * 4)
  }

  /** A copy is on its way: nothing new can be asked for until it is collected. */
  get pending(): boolean {
    return this.sync !== null
  }

  /** Copy the bound framebuffer's pixels (RGBA, 8 bits) to the GPU-side buffer. False where that can't be done. */
  request(gl: ReadbackGl): boolean {
    if (this.sync) return false
    if (this.gl !== gl || !this.buffer) {
      this.gl = gl
      this.buffer = gl.createBuffer()
      if (!this.buffer) return false
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.buffer)
      gl.bufferData(gl.PIXEL_PACK_BUFFER, this.pixels.byteLength, gl.STREAM_READ)
    } else gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.buffer)
    gl.readPixels(0, 0, this.w, this.h, gl.RGBA, gl.UNSIGNED_BYTE, 0)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
    this.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    // without a flush the fence may never be reached
    gl.flush()
    return this.sync !== null
  }

  /** The end of a frame: while a copy is awaited, a fence after all the frame drew, to tell when the GPU's queue is empty. */
  mark(): void {
    const gl = this.gl
    if (!gl || !this.sync) return
    if (this.tail) gl.deleteSync(this.tail)
    this.tail = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    gl.flush()
  }

  /**
   * The pixels of the last request, once the GPU has them ready and has nothing else queued (else null). Call before
   * the frame draws anything. `force` takes a finished copy even behind a queue: that waits for the queue.
   */
  collect(force = false): Uint8Array | null {
    const gl = this.gl
    if (!gl || !this.sync) return null
    const state = gl.clientWaitSync(this.sync, 0, 0)
    if (state === gl.TIMEOUT_EXPIRED) return null
    if (state !== gl.WAIT_FAILED && this.tail && !force && gl.clientWaitSync(this.tail, 0, 0) === gl.TIMEOUT_EXPIRED) return null
    gl.deleteSync(this.sync)
    this.sync = null
    if (this.tail) gl.deleteSync(this.tail)
    this.tail = null
    if (state === gl.WAIT_FAILED) {
      // the context was lost: its buffer went with it
      this.buffer = null
      return null
    }
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.buffer)
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, this.pixels)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
    return this.pixels
  }

  /** What was asked for is no longer wanted: it is never handed over, and the next copy may be asked for at once. */
  cancel(): void {
    if (this.gl && this.sync) this.gl.deleteSync(this.sync)
    if (this.gl && this.tail) this.gl.deleteSync(this.tail)
    this.sync = null
    this.tail = null
  }

  dispose(): void {
    this.cancel()
    if (this.gl && this.buffer) this.gl.deleteBuffer(this.buffer)
    this.buffer = null
    this.gl = null
  }
}
