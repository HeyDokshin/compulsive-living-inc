import { describe, expect, it } from 'vitest'
import { PixelReadback, type ReadbackGl } from '../../../src/engine/render/pixelReadback'

/** A context that says what was asked of it, and whose GPU finishes a copy only when told to. */
function fakeGl() {
  const log: string[] = []
  const state = { done: false, lost: false, buffers: 0 }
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
    readPixels: () => void log.push('readPixels'),
    fenceSync: () => (log.push('fenceSync'), {}),
    clientWaitSync: (_sync: unknown, _flags: number, timeout: number) => {
      log.push(`wait:${timeout}`)
      return state.lost ? 7 : state.done ? 8 : 6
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
})
