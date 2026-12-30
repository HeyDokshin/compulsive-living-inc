import { describe, expect, it } from 'vitest'
import { queriesHang } from '../../../src/engine/render/gpuNumber'
import { GpuPixel, WHOLE, type PixelGl } from '../../../src/engine/render/gpuPixel'

/** A context whose GPU gets to what it was sent only when told to; it has no queries: one asked for throws. What was made before it was lost (`life`) is refused after. */
function fakeGl() {
  const state = {
    reached: true,
    lost: false,
    life: 0,
    buffers: 0,
    freed: 0,
    syncs: 0,
    drawn: 0,
    copy: [0, 0],
    bound: null as { life: number } | null,
    waits: 0,
  }
  const gl = {
    PIXEL_PACK_BUFFER: 1,
    STREAM_READ: 2,
    RGBA: 3,
    UNSIGNED_BYTE: 4,
    SYNC_GPU_COMMANDS_COMPLETE: 5,
    TIMEOUT_EXPIRED: 6,
    CONDITION_SATISFIED: 7,
    WAIT_FAILED: 8,
    createBuffer: () => (state.buffers++, { life: state.life }),
    deleteBuffer: () => void state.freed++,
    bindBuffer: (_t: number, b: { life: number } | null) => {
      expect(b?.life ?? state.life).toBe(state.life)
      state.bound = b
    },
    bufferData: () => undefined,
    readPixels: () => {
      // without a buffer this is a read that waits
      expect(state.bound).not.toBeNull()
      state.copy = [state.drawn >> 8, state.drawn & 255]
    },
    fenceSync: () => (state.lost ? null : (state.syncs++, {})),
    deleteSync: () => void state.syncs--,
    clientWaitSync: (_s: object, _f: number, timeout: number) => {
      expect(timeout).toBe(0)
      state.waits++
      return state.lost ? 8 : state.reached ? 7 : 6
    },
    getBufferSubData: (_t: number, _o: number, out: Uint8Array) => {
      // taken before the fence has passed, the pixel would be waited for
      expect(state.reached).toBe(true)
      out.set(state.copy)
    },
    flush: () => undefined,
  }
  return { gl: gl as unknown as PixelGl, state }
}
const drawing = (state: ReturnType<typeof fakeGl>['state'], n: number) => (bit: number) => {
  expect(bit).toBe(WHOLE)
  state.drawn = n
}

describe('a number from the GPU as a pixel', () => {
  it('comes back whatever it is, and leaves nothing behind', () => {
    const { gl, state } = fakeGl()
    const r = new GpuPixel()
    for (const n of [0, 1, 255, 256, 677, 1023]) {
      expect(r.ask(gl, drawing(state, n))).toBe(true)
      expect(r.take()).toBe(n)
      expect(r.take()).toBeNull()
    }
    expect(state.freed).toBe(state.buffers)
    expect(state.syncs).toBe(0)
    // (nothing is left bound: three.js would read its own pixels into it)
    expect(state.bound).toBeNull()
  })

  it('is not taken before the GPU has got to it: one look a frame, no wait', () => {
    const { gl, state } = fakeGl()
    state.reached = false
    const r = new GpuPixel()
    r.ask(gl, drawing(state, 677))
    for (let frame = 0; frame < 100; frame++) expect(r.take()).toBeNull()
    expect(state.waits).toBe(100)
    expect(r.pending).toBe(true)
    expect(r.ask(gl, drawing(state, 1))).toBe(false)
    state.reached = true
    expect(r.take()).toBe(677)
    expect(r.pending).toBe(false)
  })

  it('no longer wanted, never arrives, and the next may be asked for at once', () => {
    const { gl, state } = fakeGl()
    state.reached = false
    const r = new GpuPixel()
    r.cancel()
    r.ask(gl, drawing(state, 3))
    r.cancel()
    expect(state.syncs).toBe(0)
    expect(r.ask(gl, drawing(state, 9))).toBe(true)
    state.reached = true
    expect(r.take()).toBe(9)
    r.ask(gl, drawing(state, 5))
    r.dispose()
    expect(state.freed).toBe(state.buffers)
  })

  it('is dropped with a lost context, and asked for anew when it is back', () => {
    const { gl, state } = fakeGl()
    state.reached = false
    const r = new GpuPixel()
    r.ask(gl, drawing(state, 3))
    state.lost = true
    expect(r.take()).toBeNull()
    expect(r.pending).toBe(false)
    expect(r.ask(gl, drawing(state, 4))).toBe(false)
    expect(r.pending).toBe(false)
    state.lost = false
    state.reached = true
    expect(r.ask(gl, drawing(state, 5))).toBe(true)
    expect(r.take()).toBe(5)
  })

  it('is right after a context lost and restored while nothing was asked for', () => {
    const { gl, state } = fakeGl()
    const r = new GpuPixel()
    r.ask(gl, drawing(state, 677))
    expect(r.take()).toBe(677)
    state.life++
    for (const n of [100, 900]) {
      expect(r.ask(gl, drawing(state, n))).toBe(true)
      expect(r.take()).toBe(n)
    }
  })
})

it('queries are kept from WebKit, whatever the browser on it is called, and from nobody else', () => {
  const ios = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)'
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit'
  expect(queriesHang(`${ios} Version/27.3 Mobile/15E148 Safari/604.1`)).toBe(true)
  // Chrome and Firefox on an iPhone are WebKit too, and so is a page an app opens, or one put on the Home Screen
  expect(queriesHang(`${ios} CriOS/143.0.0.0 Mobile/15E148 Safari/604.1`)).toBe(true)
  expect(queriesHang(`${ios} FxiOS/145.0 Mobile/15E148 Safari/605.1.15`)).toBe(true)
  expect(queriesHang(`${ios} Mobile/15E148`)).toBe(true)
  expect(queriesHang(`${mac}/605.1.15 (KHTML, like Gecko) Version/26.6 Safari/605.1.15`)).toBe(true)
  expect(queriesHang(`${mac}/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36`)).toBe(false)
  expect(queriesHang(`${mac}/537.36 (KHTML, like Gecko) HeadlessChrome/143.0.0.0 Safari/537.36`)).toBe(false)
  expect(queriesHang(`${mac}/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0`)).toBe(false)
  expect(queriesHang('Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:145.0) Gecko/20100101 Firefox/145.0')).toBe(false)
  expect(queriesHang('Node.js/24')).toBe(false)
})
