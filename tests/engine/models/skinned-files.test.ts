/**
 * Real characters and what is read for them: one whose file could not be read is asked for again, whether the lighter look
 * is meant is settled when it is asked for, and the fur goes with the body it grows on.
 */
import { BufferGeometry, type BufferAttribute, type Mesh, type Object3D } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import type { SkinnedLibrary } from '../../../src/engine/models/SkinnedLibrary'
import { disposeView } from '../../../src/engine/render/disposeView'
import { cast } from '../../helpers/cast'

vi.setConfig({ testTimeout: 60_000 })
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** The files are read here without their pictures, so nothing says where fur is: let it be all over. */
function furry(): void {
  const set = BufferGeometry.prototype.setAttribute
  vi.spyOn(BufferGeometry.prototype, 'setAttribute').mockImplementation(function (this: BufferGeometry, name, attribute) {
    if (name === 'kindA') (attribute as BufferAttribute).array.fill(255)
    return set.call(this, name, attribute)
  })
}

/** The library with the real files, nobody of them in memory. */
async function library(): Promise<SkinnedLibrary> {
  const { lib } = (await cast(['events:bruno']))[0]!
  lib.clear()
  return lib
}
const shown = (view: Object3D) => vi.waitFor(() => expect(view.children.length).toBe(1), 20_000)
/** The geometry of its body, and of its fur. */
const skins = (view: Object3D) => {
  const out: { body?: BufferGeometry; fur?: BufferGeometry } = {}
  view.traverse((o) => void ((o as Mesh).isMesh && (out[o.userData.furLayer ? 'fur' : 'body'] ??= (o as Mesh).geometry)))
  return out
}

it('the graphics turned while a file is on its way change nothing of what it is read for', async () => {
  furry()
  const lib = await library()
  const [full, light] = [false, true].map((on) => {
    lib.light = on
    const view = lib.create('events:bruno')
    lib.light = !on
    return view
  }) as [Object3D, Object3D]
  await Promise.all([full, light].map(shown))
  expect(skins(full).fur).toBeDefined()
  expect(skins(light).fur).toBeUndefined()
  expect(skins(light).body!.getAttribute('position').count).toBeLessThan(skins(full).body!.getAttribute('position').count)
})

it('fur leaves memory with the body it grows on, once', async () => {
  furry()
  const lib = await library()
  const view = lib.create('events:bruno')
  await shown(view)
  const { body, fur } = skins(view)
  const freed: string[] = []
  body!.addEventListener('dispose', () => void freed.push('body'))
  fur!.addEventListener('dispose', () => void freed.push('fur'))
  disposeView(view)
  lib.tidy(179)
  expect(freed).toEqual([])
  lib.tidy(2)
  lib.tidy(999)
  expect(freed.sort()).toEqual(['body', 'fur'])
})

/** A file that came and is none. */
const spoilt = () => Promise.resolve(new Response('no file'))

it('one whose file could not be read is there for whoever comes later, and it is said once each time it is asked for', async () => {
  const lib = await library()
  const said = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  const read = globalThis.fetch
  const broken = vi.fn(spoilt)
  vi.stubGlobal('fetch', broken)
  /** Someone comes, waits in vain and goes. */
  const comes = async () => {
    const view = lib.create('events:bruno')
    await new Promise((done) => setTimeout(done, 50))
    expect(view.children).toHaveLength(0)
    disposeView(view)
  }
  await comes()
  const tries = broken.mock.calls.length
  for (let i = 0; i < 3; i++) {
    lib.tidy(50)
    await comes()
  }
  expect(said).toHaveBeenCalledTimes(1)
  expect(broken).toHaveBeenCalledTimes(tries)
  lib.askAgain()
  await comes()
  expect(said).toHaveBeenCalledTimes(2)
  lib.askAgain()
  vi.stubGlobal('fetch', read)
  await shown(lib.create('events:bruno'))
})

it('one whose file could not be had now is asked for by the next who comes', async () => {
  const lib = await library()
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  const read = globalThis.fetch
  vi.stubGlobal('fetch', () => Promise.resolve(new Response('', { status: 404 })))
  const early = lib.create('events:bruno')
  await vi.waitFor(() => expect(console.error).toHaveBeenCalled())
  vi.stubGlobal('fetch', read)
  await shown(lib.create('events:bruno'))
  // (…and the one who waits, when it is asked for again)
  expect(early.children).toHaveLength(0)
  lib.askAgain()
  await shown(early)
})

it('…also when it was the clips it borrows that could not be read', async () => {
  const lib = await library()
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  const read = globalThis.fetch
  // (Bruno walks as the boy does)
  vi.stubGlobal('fetch', (url: string) => (url.startsWith('player:') ? spoilt() : read(url)))
  const view = lib.create('events:bruno')
  await vi.waitFor(() => expect(console.error).toHaveBeenCalledTimes(1), 20_000)
  disposeView(view)
  lib.askAgain()
  vi.stubGlobal('fetch', read)
  await shown(lib.create('events:bruno'))
})
