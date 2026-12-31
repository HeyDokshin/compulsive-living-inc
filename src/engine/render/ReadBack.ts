import type { WebGLRenderer, WebGLRenderTarget } from 'three'

/** A GPU that never catches up with the frames keeps a finished picture waiting for so long at the most (ms)… */
const PATIENCE = 600
/** …and with no frames at all (a hidden page, a stopped game) it is taken without one after this (ms). */
const NO_FRAMES = 1000

interface Asked {
  sync: WebGLSync
  buffer: WebGLBuffer
  into: Uint8Array | Uint8ClampedArray
  soon: boolean
  since: number
  done: () => void
  fail: (e: Error) => void
}

/**
 * Pixels of pictures drawn off screen (icons, portraits), without stopping the game for them. Taking them is a question
 * the page asks the GPU, and it waits until everything sent there by then is done, ready though they are: right after a
 * frame was sent that is the whole frame, for each picture anew. So they are taken as a frame begins, all that are ready
 * together, and only when the frames before it are done too (`mark`), so that there is nothing left to wait for.
 * Measured with the shop's catalogue in software GL: docs/07-graphics.md, «Картинки вещей».
 */
export class ReadBack {
  private readonly asked: Asked[] = []
  /** After everything the last frame drew (only while something is asked for). */
  private tail: WebGLSync | null = null
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor(private readonly renderer: WebGLRenderer) {}

  private get gl(): WebGL2RenderingContext {
    return this.renderer.getContext() as WebGL2RenderingContext
  }

  /**
   * The whole of `target` as it is now, into `into` (bottom row first), a frame or two later. `soon`: somebody turns the
   * thing by hand: rather wait for the GPU than show it late. The caller sets its render target again after this.
   */
  read(target: WebGLRenderTarget, into: Uint8Array | Uint8ClampedArray, soon = false): Promise<void> {
    const { gl } = this
    const { __webglFramebuffer } = this.renderer.properties.get(target) as { __webglFramebuffer: WebGLFramebuffer }
    this.renderer.state.bindFramebuffer(gl.FRAMEBUFFER, __webglFramebuffer)
    const buffer = gl.createBuffer()
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer)
    gl.bufferData(gl.PIXEL_PACK_BUFFER, into.byteLength, gl.STREAM_READ)
    gl.readPixels(0, 0, target.width, target.height, gl.RGBA, gl.UNSIGNED_BYTE, 0)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    // (without a flush it may never be reached)
    gl.flush()
    if (!sync) {
      gl.deleteBuffer(buffer)
      return Promise.reject(new Error('the graphics are lost'))
    }
    return new Promise((done, fail) => {
      this.asked.push({ sync, buffer, into, soon, since: performance.now(), done, fail })
      this.watch()
    })
  }

  /** As a frame begins, before anything of it is sent. */
  settle(): void {
    if (this.asked.length) this.take(!this.tail || this.gl.clientWaitSync(this.tail, 0, 0) !== this.gl.TIMEOUT_EXPIRED)
  }

  /** As a frame ends. */
  mark(): void {
    if (!this.asked.length) return
    const { gl } = this
    if (this.tail) gl.deleteSync(this.tail)
    this.tail = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    gl.flush()
  }

  /** What is ready, if the GPU has nothing else to do (`idle`) or somebody has waited enough: then it is one wait for all of it. */
  private take(idle: boolean): void {
    const { gl, asked } = this
    const now = performance.now()
    if (!idle && !asked.some((one) => (one.soon || now - one.since > PATIENCE) && gl.clientWaitSync(one.sync, 0, 0) !== gl.TIMEOUT_EXPIRED)) return
    let left = 0
    for (const one of asked) {
      const state = gl.clientWaitSync(one.sync, 0, 0)
      if (state === gl.TIMEOUT_EXPIRED) {
        asked[left++] = one
        continue
      }
      const lost = state === gl.WAIT_FAILED
      if (!lost) {
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, one.buffer)
        gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, one.into)
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
      }
      gl.deleteBuffer(one.buffer)
      gl.deleteSync(one.sync)
      if (lost) one.fail(new Error('the graphics are lost'))
      else one.done()
    }
    asked.length = left
    if (!left && this.tail) {
      gl.deleteSync(this.tail)
      this.tail = null
    }
    this.watch()
  }

  private watch(): void {
    clearTimeout(this.timer)
    this.timer = this.asked.length ? setTimeout(() => (this.take(true), this.watch()), NO_FRAMES) : undefined
  }
}
