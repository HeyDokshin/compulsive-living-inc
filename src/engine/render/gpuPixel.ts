/**
 * One number the GPU worked out, told to the page as a pixel: for browsers where asking by queries can hang the page
 * for good (`queriesHang` in `gpuNumber.ts`, whose place this takes). The pixel is copied into a buffer on the GPU with
 * a fence after it (`ask`), and taken in a later frame, before that draws anything, once the fence has passed (`take`):
 * the copy is there, and what is left to wait for is only the commands on their way to the GPU's process. Each number
 * has a buffer of its own: one kept from before the context was lost and restored would be refused, and its old pixel
 * taken for a new one. No three.js: tested against a fake context.
 */
import type { NumberFromGpu } from './gpuNumber'

/** The parts of WebGL2 this uses. */
export type PixelGl = Pick<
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

/** In place of a bit: draw the whole number, as a colour — its high byte red, its low byte green. */
export const WHOLE = -1

export class GpuPixel implements NumberFromGpu<PixelGl> {
  private gl: PixelGl | null = null
  private buffer: WebGLBuffer | null = null
  private sync: WebGLSync | null = null
  private readonly pixel = new Uint8Array(4)

  get pending(): boolean {
    return this.sync !== null
  }

  /** `draw(WHOLE)` draws the number over the first pixel of the framebuffer it leaves bound (RGBA, 8 bits). */
  ask(gl: PixelGl, draw: (bit: number) => void): boolean {
    if (this.sync) return false
    this.gl = gl
    this.buffer = gl.createBuffer()
    if (!this.buffer) return false
    draw(WHOLE)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.buffer)
    gl.bufferData(gl.PIXEL_PACK_BUFFER, this.pixel.byteLength, gl.STREAM_READ)
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, 0)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
    this.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    // without a flush the fence may never be reached
    gl.flush()
    if (!this.sync) this.cancel()
    return this.sync !== null
  }

  take(): number | null {
    const gl = this.gl
    if (!gl || !this.sync) return null
    const state = gl.clientWaitSync(this.sync, 0, 0)
    if (state === gl.TIMEOUT_EXPIRED) return null
    // (failed: the context was lost, and the pixel with it)
    const come = state !== gl.WAIT_FAILED
    if (come) {
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.buffer)
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, this.pixel)
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
    }
    this.cancel()
    if (!come) return null
    return (this.pixel[0]! << 8) | this.pixel[1]!
  }

  cancel(): void {
    if (this.sync) this.gl?.deleteSync(this.sync)
    if (this.buffer) this.gl?.deleteBuffer(this.buffer)
    this.sync = null
    this.buffer = null
  }

  dispose(): void {
    this.cancel()
    this.gl = null
  }
}
