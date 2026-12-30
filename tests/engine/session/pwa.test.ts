import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { appFiles, ICON_FILES, manifest, serviceWorker } from '../../../tools/pwa'
import { appHeight } from '../../../src/engine/session/install'

describe('installable game', () => {
  it('every icon of the manifest is a PNG of the size it says', () => {
    const { icons } = JSON.parse(manifest()) as { icons: { src: string; sizes: string }[] }
    expect(icons.map((i) => i.src)).toEqual(ICON_FILES)
    for (const { src, sizes } of icons) {
      const png = readFileSync(`tools/icons/${src}`)
      expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(sizes)
      expect(png[25], 'no alpha: iOS paints it black').toBe(2)
    }
  })

  it('the manifest names the game and has an icon Android may cut', () => {
    const m = JSON.parse(manifest())
    expect(m.name).toBe('Compulsive Living')
    expect(m.start_url).toBe('./')
    expect(m.icons.some((i: { purpose: string }) => i.purpose === 'maskable')).toBe(true)
  })

  it('beside the page of the site lie the manifest, the worker and every icon', () => {
    expect(appFiles('9.9.9', []).map((f) => f.name)).toEqual(['manifest.webmanifest', 'sw.js', ...ICON_FILES])
  })
})

/** The service worker with a network and a store of its own. */
function worker(version: string, models: string[], stores = new Map<string, Map<string, string>>()) {
  const SITE = 'https://a.b/game/'
  const on: Record<string, (e: object) => void> = {}
  const net = { up: true, asked: [] as string[] }
  const key = (r: string | { url: string }) => new URL(typeof r === 'string' ? r : r.url, SITE).href
  const answer = (body: string) => ({ ok: true, body, clone: () => answer(body) })
  const fetch = async (r: string | { url: string }) => {
    net.asked.push(key(r).slice(SITE.length))
    if (!net.up) throw new Error('no network')
    return key(r).endsWith('gone.glb') ? { ...answer('404'), ok: false } : answer(`net:${key(r).slice(SITE.length)}`)
  }
  const open = async (name: string) => {
    const store = stores.get(name) ?? new Map<string, string>()
    stores.set(name, store)
    return {
      match: async (r: string | { url: string }) => (store.has(key(r)) ? answer(store.get(key(r))!) : undefined),
      put: async (r: string | { url: string }, res: { body: string }) => void store.set(key(r), res.body),
      addAll: async (all: Array<{ url: string }>) => all.forEach((f) => store.set(key(f), 'kept')),
      keys: async () => [...store.keys()].map((url) => ({ url })),
      delete: async (r: { url: string }) => store.delete(r.url),
    }
  }
  const caches = { open, keys: async () => [...stores.keys()], delete: async (name: string) => stores.delete(name) }
  const self = {
    addEventListener: (name: string, f: (e: object) => void) => void (on[name] = f),
    skipWaiting: () => {},
    clients: { claim: async () => {} },
    registration: { scope: SITE },
  }
  class Request {
    constructor(readonly url: string) {}
  }
  new Function('self', 'caches', 'fetch', 'location', 'Request', serviceWorker(version, models))(self, caches, fetch, { origin: 'https://a.b' }, Request)
  const send = async (name: string, event: object = {}) => {
    const kept: unknown[] = []
    let answer: unknown
    on[name]!({ ...event, waitUntil: (p: unknown) => kept.push(p), respondWith: (p: unknown) => (answer = p) })
    const given = (await answer) as { body: string } | undefined
    await Promise.all(kept)
    return given
  }
  const get = async (path: string, mode = 'cors') => (await send('fetch', { request: { method: 'GET', url: SITE + path, mode } }))?.body
  return { stores, net, send, get, kept: (name: string) => [...(stores.get(name)?.keys() ?? [])].map((k) => k.slice(SITE.length)) }
}

describe('playing without a network', () => {
  const MODELS = 'compulsive-living-models'

  it('a model is fetched once, and is there without a network', async () => {
    const w = worker('1', ['boy-1.glb'])
    expect(await w.get('models/boy-1.glb')).toBe('net:models/boy-1.glb')
    w.net.up = false
    expect(await w.get('models/boy-1.glb')).toBe('net:models/boy-1.glb')
    expect(w.net.asked).toEqual(['models/boy-1.glb'])
  })

  it('a model that is not there is an error, not the page in its place', async () => {
    const w = worker('1', [])
    await w.send('install')
    expect(await w.get('models/gone.glb')).toBe('404')
    expect(w.kept(MODELS)).toEqual([])
    w.net.up = false
    await expect(w.get('models/gone.glb')).rejects.toThrow('no network')
  })

  it('the page is the newest there is, and the copy without a network, whatever its address says', async () => {
    const w = worker('1', [])
    await w.send('install')
    w.net.up = false
    expect(await w.get('index.html?test', 'navigate')).toBe('kept')
    w.net.up = true
    expect(await w.get('', 'navigate')).toBe('net:')
  })

  it('once the page is playing, the models nobody has needed yet are fetched too', async () => {
    const w = worker('1', ['boy-1.glb', 'fox-1.glb'])
    await w.get('models/boy-1.glb')
    await w.send('message', { data: 'keep' })
    expect(w.net.asked).toEqual(['models/boy-1.glb', 'models/fox-1.glb'])
    expect(w.kept(MODELS)).toEqual(['models/boy-1.glb', 'models/fox-1.glb'])
  })

  it('one that does not come does not keep the others', async () => {
    const w = worker('1', ['gone.glb', 'fox-1.glb'])
    await w.send('message', { data: 'keep' })
    expect(w.kept(MODELS)).toEqual(['models/fox-1.glb'])
  })

  it('a new release keeps the models that are the same, and drops the others and the old page', async () => {
    const old = worker('1', ['boy-1.glb', 'fox-1.glb'])
    await old.send('install')
    await old.send('message', { data: 'keep' })
    const w = worker('2', ['boy-1.glb', 'fox-2.glb'], old.stores)
    await w.send('install')
    await w.send('activate')
    expect([...w.stores.keys()].sort()).toEqual(['compulsive-living-2', MODELS])
    expect(w.kept(MODELS)).toEqual(['models/boy-1.glb'])
  })
})

describe('an installed iPhone app fills its screen', () => {
  it('takes the screen height the way the phone is held (iOS reports the screen upright)', () => {
    expect(appHeight(390, 844, false)).toBe(844)
    expect(appHeight(390, 844, true)).toBe(390)
    expect(appHeight(844, 390, false)).toBe(844)
  })
})
