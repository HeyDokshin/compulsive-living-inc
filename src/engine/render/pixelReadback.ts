/**
 * A few pixels read back from the GPU without stopping the frame for it. Reading is a question the page asks the
 * GPU and waits on: asked in the middle of a frame, the wait is as long as everything drawn so far takes (a whole
 * frame's worth, 16–57 ms measured, and far more when frames queue up). So the pixels are copied into a buffer
 * on the GPU with a fence after them (`request`), and taken out at the start of a later frame, before anything of
 * it is drawn, and only once the fence says the copy is done (`collect`). No three.js: tested against a fake context.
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

  /** The pixels of the last request, once the GPU has them ready (else null). Call before the frame draws anything. */
  collect(): Uint8Array | null {
    const gl = this.gl
    if (!gl || !this.sync) return null
    const state = gl.clientWaitSync(this.sync, 0, 0)
    if (state === gl.TIMEOUT_EXPIRED) return null
    gl.deleteSync(this.sync)
    this.sync = null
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

  dispose(): void {
    if (this.gl && this.sync) this.gl.deleteSync(this.sync)
    if (this.gl && this.buffer) this.gl.deleteBuffer(this.buffer)
    this.sync = null
    this.buffer = null
    this.gl = null
  }
}
