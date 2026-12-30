/** Files of the one-file game: blocks on its page, turned into bytes when first read, and off the page then. */
import { afterEach, expect, it, vi } from 'vitest'
import { arrived, FileLost, readFile } from '../../../src/engine/assets/files'

const bytes = (b: ArrayBuffer) => [...new Uint8Array(b)]

function page(blocks: Record<string, number[]>) {
  const left = new Map(Object.entries(blocks).map(([name, data]) => [`file:${name}`, Buffer.from(data).toString('base64')]))
  vi.stubGlobal('document', {
    getElementById: (id: string) => (left.has(id) ? { tagName: 'SCRIPT', textContent: left.get(id), remove: () => left.delete(id) } : null),
  })
  return left
}
afterEach(() => vi.unstubAllGlobals())

it('is read off the page, which keeps its text no longer; and again from what was read', async () => {
  const left = page({ 'boy-1.glb': [0, 255, 7], 'fox-1.glb': [1] })
  const [one, other] = await Promise.all([readFile('file:///game/models/boy-1.glb'), readFile('file:///game/models/boy-1.glb')])
  expect([bytes(one), bytes(other)]).toEqual([
    [0, 255, 7],
    [0, 255, 7],
  ])
  expect([...left.keys()]).toEqual(['file:fox-1.glb'])
  expect(bytes(await readFile('file:///game/models/boy-1.glb'))).toEqual([0, 255, 7])
})

it('does without the browser’s own reader of base64', async () => {
  page({ 'old-1.glb': [200, 1, 0, 9] })
  vi.stubGlobal(
    'Uint8Array',
    class extends Uint8Array {
      static fromBase64 = undefined
    },
  )
  expect(bytes(await readFile('./models/old-1.glb'))).toEqual([200, 1, 0, 9])
})

it('what is not on the page is fetched, a mod’s file and one that is an address in itself too', async () => {
  page({})
  const asked = vi.fn(async () => new Response(new Uint8Array([4, 5])))
  vi.stubGlobal('fetch', asked)
  for (const url of ['https://a.b/models/x-1.glb', 'blob:https://a.b/boy-1.glb', 'data:model/gltf-binary;base64,AAAA/boy-1.glb'])
    expect(bytes(await readFile(url))).toEqual([4, 5])
  expect(asked).toHaveBeenCalledTimes(3)
})

it('a file the server has not got is an error at once, not a page that says so', async () => {
  page({})
  const asked = vi.fn(async () => new Response('not found', { status: 404 }))
  vi.stubGlobal('fetch', asked)
  await expect(readFile('https://a.b/models/gone-1.glb')).rejects.toThrow('gone-1.glb: 404')
  expect(asked).toHaveBeenCalledTimes(1)
})

it('is asked for anew when nothing has come for a while', async () => {
  page({})
  vi.useFakeTimers()
  try {
    let hangs = true
    const asked = vi.fn((_: string, { signal }: RequestInit) =>
      hangs
        ? new Promise<Response>((_, no) => signal!.addEventListener('abort', () => ((hangs = false), no(new Error('cut')))))
        : Promise.resolve(new Response(new Uint8Array([7]))),
    )
    vi.stubGlobal('fetch', asked)
    const come = readFile('https://a.b/models/hung-1.glb')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(asked).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(bytes(await come)).toEqual([7])
  } finally {
    vi.useRealTimers()
  }
})

it('is asked for again when the network fails, and given up after a while as lost', async () => {
  page({})
  vi.useFakeTimers()
  try {
    let fails = 2
    const asked = vi.fn(async () => {
      if (fails-- > 0) throw new TypeError('no network')
      return new Response(new Uint8Array([4, 5]))
    })
    vi.stubGlobal('fetch', asked)
    const before = arrived.bytes
    const come = readFile('https://a.b/models/slow-1.glb')
    await vi.runAllTimersAsync()
    expect(bytes(await come)).toEqual([4, 5])
    expect(arrived.bytes - before).toBe(2)
    fails = Infinity
    const lost = expect(readFile('https://a.b/models/slow-1.glb')).rejects.toBeInstanceOf(FileLost)
    await vi.runAllTimersAsync()
    await lost
    expect(asked).toHaveBeenCalledTimes(3 + 4)
  } finally {
    vi.useRealTimers()
  }
})
