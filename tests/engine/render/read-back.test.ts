/** Pictures drawn off screen come back at the start of a frame, all that are ready at once (render/ReadBack.ts). */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ReadBack } from '../../../src/engine/render/ReadBack'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

function gpu() {
  let made = 0
  let asking = false
  const did: string[] = []
  const signaled = new Set<number>()
  const gl = {
    createBuffer: () => ({ id: ++made }),
    bindBuffer: () => {},
    bufferData: () => {},
    readPixels: () => ((asking = true), void did.push('ask')),
    // (a frame's own mark is never passed: a GPU that is behind)
    fenceSync: () => (asking ? ((asking = false), made) : 99),
    flush: () => {},
    clientWaitSync: (sync: number) => (signaled.has(-1) ? gl.WAIT_FAILED : signaled.has(sync) ? gl.CONDITION_SATISFIED : gl.TIMEOUT_EXPIRED),
    getBufferSubData: (_: number, __: number, into: Uint8Array) => (did.push('take'), into.fill(7)),
    deleteBuffer: () => void did.push('free'),
    deleteSync: () => {},
    WAIT_FAILED: 1,
    CONDITION_SATISFIED: 2,
    TIMEOUT_EXPIRED: 3,
  }
  const renderer = { getContext: () => gl, state: { bindFramebuffer: () => {} }, properties: { get: () => ({ __webglFramebuffer: {} }) } }
  return { did, signaled, back: new ReadBack(renderer as never) }
}
const target = { width: 1, height: 1 } as never

it('takes nothing between frames, and all that is ready at the start of one', async () => {
  const { did, signaled, back } = gpu()
  const pixels = [0, 1, 2].map(() => new Uint8Array(4))
  const done: number[] = []
  pixels.forEach((p, i) => void back.read(target, p).then(() => done.push(i)))
  signaled.add(1).add(2)
  await vi.advanceTimersByTimeAsync(100)
  expect(did).toEqual(['ask', 'ask', 'ask'])
  back.settle()
  await Promise.resolve()
  expect(did.slice(3)).toEqual(['take', 'free', 'take', 'free'])
  expect(done).toEqual([0, 1])
  expect([pixels[0]![0], pixels[2]![0]]).toEqual([7, 0])
  signaled.add(3)
  back.settle()
  await Promise.resolve()
  expect(done).toEqual([0, 1, 2])
})

it('waits while the frames sent since are not done, and takes all of it in one go when that lasts too long', async () => {
  const { did, signaled, back } = gpu()
  void back.read(target, new Uint8Array(4))
  void back.read(target, new Uint8Array(4))
  signaled.add(1).add(2)
  const frame = async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms)
    back.settle()
    back.mark()
  }
  back.mark()
  await frame(200)
  await frame(200)
  expect(did).toEqual(['ask', 'ask'])
  await frame(300)
  expect(did.slice(2)).toEqual(['take', 'free', 'take', 'free'])
})

it('takes at once what somebody turns by hand', async () => {
  const { did, signaled, back } = gpu()
  void back.read(target, new Uint8Array(4), true)
  back.mark()
  back.settle()
  expect(did).toEqual(['ask'])
  signaled.add(1)
  back.settle()
  expect(did).toEqual(['ask', 'take', 'free'])
})

it('with no frames coming (a hidden page, a stopped game) it is taken all the same, a little later', async () => {
  const { signaled, back } = gpu()
  let done = false
  void back.read(target, new Uint8Array(4)).then(() => (done = true))
  await vi.advanceTimersByTimeAsync(3000)
  expect(done).toBe(false)
  signaled.add(1)
  await vi.advanceTimersByTimeAsync(3000)
  expect(done).toBe(true)
  expect(vi.getTimerCount()).toBe(0)
})

it('says so when the graphics are lost, and lets go of what was asked for', async () => {
  const { did, signaled, back } = gpu()
  const read = back.read(target, new Uint8Array(4))
  signaled.add(-1)
  back.settle()
  await expect(read).rejects.toThrow()
  expect(did).toEqual(['ask', 'free'])
})
