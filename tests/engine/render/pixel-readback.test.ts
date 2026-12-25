import { describe, expect, it } from 'vitest'
import { PixelReadback, type ReadbackGl } from '../../../src/engine/render/pixelReadback'

/** A context that says what was asked of it, and whose GPU finishes a copy only when told to. */
function fakeGl() {
  const log: string[] = []
  const state = { done: false, lost: false, buffers: 0, copied: false, caughtUp: true }
  const gl = {
    PIXEL_PACK_BUFFER: 1,
    STREAM_READ: 2,
    RGBA: 3,
    UNSIGNED_BYTE: 4,
    SYNC_GPU_COMMANDS_COMPLETE: 5,
    TIMEOUT_EXPIRED: 6,
    WAIT_FAILED: 7,
    createBuffer: () => (state.buffers++, log.push('createBuffer'), {}),
    deleteBuffer: () => void log.push('deleteBuffer'),
    bindBuffer: () => undefined,
    bufferData: () => undefined,
    readPixels: () => void (log.push('readPixels'), (state.copied = true)),
    // the fence right after a copy is the copy's; the others are frame ends
    fenceSync: () => {
      log.push('fenceSync')
      const tail = !state.copied
      state.copied = false
      return { tail }
    },
    clientWaitSync: (sync: { tail: boolean }, _flags: number, timeout: number) => {
      log.push(`wait:${timeout}`)
      if (state.lost) return 7
      return (sync.tail ? state.caughtUp : state.done) ? 8 : 6
    },
    deleteSync: () => void log.push('deleteSync'),
    getBufferSubData: (_target: number, _offset: number, out: Uint8Array) => {
      log.push('getBufferSubData')
      out.fill(9)
    },
    flush: () => void log.push('flush'),
  }
  return { gl: gl as unknown as ReadbackGl, log, state }
}

describe('pixels read back without waiting for the GPU', () => {
  it('takes the pixels only once the copy is done, and never waits for it', () => {
    const { gl, log, state } = fakeGl()
    const r = new PixelReadback(16, 9)
    expect(r.collect()).toBeNull()
    expect(r.request(gl)).toBe(true)
    expect(r.pending).toBe(true)
    expect(log).toContain('flush')
    // frames go by, the GPU is not done: the buffer is not touched
    expect(r.collect()).toBeNull()
    expect(r.collect()).toBeNull()
    expect(log).not.toContain('getBufferSubData')
    state.done = true
    const px = r.collect()
    expect(px).toHaveLength(16 * 9 * 4)
    expect(px![0]).toBe(9)
    expect(r.pending).toBe(false)
    // every look at the fence was without a wait
    expect(log.filter((l) => l.startsWith('wait:'))).toEqual(['wait:0', 'wait:0', 'wait:0'])
    // taken once: nothing more until the next request
    expect(r.collect()).toBeNull()
    expect(log.filter((l) => l === 'getBufferSubData')).toHaveLength(1)
  })

  it('asks for one copy at a time and keeps its buffer between them', () => {
    const { gl, log, state } = fakeGl()
    const r = new PixelReadback(4, 4)
    expect(r.request(gl)).toBe(true)
    expect(r.request(gl)).toBe(false)
    expect(log.filter((l) => l === 'readPixels')).toHaveLength(1)
    state.done = true
    r.collect()
    expect(r.request(gl)).toBe(true)
    expect(state.buffers).toBe(1)
  })

  it('drops the copy when the context is lost, and starts over on the next request', () => {
    const { gl, log, state } = fakeGl()
    const r = new PixelReadback(4, 4)
    r.request(gl)
    state.lost = true
    expect(r.collect()).toBeNull()
    expect(r.pending).toBe(false)
    expect(log).not.toContain('getBufferSubData')
    state.lost = false
    state.done = true
    expect(r.request(gl)).toBe(true)
    expect(state.buffers).toBe(2)
    expect(r.collect()).not.toBeNull()
  })

  it('leaves a finished copy alone while the GPU is behind with the frames drawn since', () => {
    const { gl, log, state } = fakeGl()
    const r = new PixelReadback(4, 4)
    r.request(gl)
    state.done = true
    state.caughtUp = false
    r.mark()
    expect(r.collect()).toBeNull()
    r.mark()
    expect(r.collect()).toBeNull()
    expect(r.pending).toBe(true)
    expect(log).not.toContain('getBufferSubData')
    // each frame's end replaces the fence of the one before
    expect(log.filter((l) => l === 'deleteSync')).toHaveLength(1)
    state.caughtUp = true
    r.mark()
    expect(r.collect()).not.toBeNull()
    expect(r.pending).toBe(false)
  })

  it('takes a finished copy from behind the queue when told it can wait no longer', () => {
    const { gl, state } = fakeGl()
    const r = new PixelReadback(4, 4)
    r.request(gl)
    r.mark()
    state.caughtUp = false
    // not even then before the copy itself is done
    expect(r.collect(true)).toBeNull()
    state.done = true
    expect(r.collect()).toBeNull()
    expect(r.collect(true)).not.toBeNull()
  })

  it('forgets what was asked for when told to: it never arrives, and the next copy may start at once', () => {
    const { gl, log, state } = fakeGl()
    const r = new PixelReadback(4, 4)
    r.cancel()
    r.request(gl)
    r.mark()
    state.done = true
    r.cancel()
    expect(r.pending).toBe(false)
    expect(r.collect(true)).toBeNull()
    expect(log).not.toContain('getBufferSubData')
    // both fences let go, the buffer kept
    expect(log.filter((l) => l === 'deleteSync')).toHaveLength(2)
    expect(r.request(gl)).toBe(true)
    expect(state.buffers).toBe(1)
    expect(r.collect()).not.toBeNull()
  })

  it('marks no frame ends when no copy is awaited', () => {
    const { gl, log, state } = fakeGl()
    const r = new PixelReadback(4, 4)
    r.mark()
    r.request(gl)
    state.done = true
    r.collect()
    r.mark()
    expect(log.filter((l) => l === 'fenceSync')).toHaveLength(1)
  })
})
