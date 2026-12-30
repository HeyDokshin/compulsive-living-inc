/**
 * The game as an app installed from its page (GitHub Pages): a web app manifest, icons with the
 * game's logo (tools/icons) and a service worker that keeps a copy of the game
 * for playing without a network. They lie beside the page of the site (dist/web, tools/modelBlocks.ts); the one-file
 * game doesn't use them. Pure parts are tested in tests/engine/session/pwa.test.ts.
 */
import { readFileSync } from 'node:fs'

export const ICON_SIZES = [192, 512] as const

/** Every icon file (made from the logo by tools/icons/icons.py). */
export const ICON_FILES = [...ICON_SIZES.map((s) => `icon-${s}.png`), 'icon-maskable-512.png']

export function manifest(): string {
  return JSON.stringify(
    {
      name: 'Compulsive Living',
      short_name: 'Compulsive Living',
      description: 'Уютная жизнь на воксельном острове',
      lang: 'ru',
      start_url: './',
      scope: './',
      display: 'fullscreen',
      display_override: ['fullscreen', 'standalone'],
      orientation: 'any',
      background_color: '#9fd3e6',
      theme_color: '#9fd3e6',
      icons: [
        ...ICON_SIZES.map((s) => ({ src: `icon-${s}.png`, sizes: `${s}x${s}`, type: 'image/png', purpose: 'any' })),
        { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    null,
    2,
  )
}

/** What the service worker keeps of the page itself for playing without a network (`./` is the page). */
const OFFLINE_FILES = ['./', './manifest.webmanifest', ...ICON_FILES.map((f) => `./${f}`)]

/**
 * The service worker. The page comes from the network when there is one (and the copy is refreshed), else from the copy.
 * The models (`models`: their file names) never change under one name: once here they are not asked for again, and those
 * nobody has needed yet are fetched when the page says it is playing. Other sites (the weather) are not touched.
 */
export function serviceWorker(version: string, models: readonly string[]): string {
  return `// Compulsive Living ${version}: keeps a copy of the game for playing without a network.
const CACHE = 'compulsive-living-${version}'
const MODELS = 'compulsive-living-models'
const FILES = ${JSON.stringify(OFFLINE_FILES)}
const NAMES = ${JSON.stringify(models.map((name) => `./models/${name}`))}
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()))
})
async function tidy() {
  for (const key of await caches.keys()) if (key.startsWith('compulsive-living-') && key !== CACHE && key !== MODELS) await caches.delete(key)
  const kept = await caches.open(MODELS)
  const now = new Set(NAMES.map((name) => new URL(name, self.registration.scope).href))
  for (const req of await kept.keys()) if (!now.has(req.url)) await kept.delete(req)
  await self.clients.claim()
}
self.addEventListener('activate', (e) => e.waitUntil(tidy()))
async function model(e) {
  const req = e.request
  const kept = await caches.open(MODELS)
  const hit = await kept.match(req)
  if (hit) return hit
  const res = await fetch(req)
  // (the page has it as it comes, and sees that it does)
  if (res.ok) e.waitUntil(kept.put(req, res.clone()).catch(() => {}))
  return res
}
async function file(e) {
  const kept = await caches.open(CACHE)
  const key = e.request.mode === 'navigate' ? './' : e.request
  try {
    const res = await fetch(e.request)
    if (res.ok) e.waitUntil(kept.put(key, res.clone()).catch(() => {}))
    return res
  } catch (error) {
    const hit = await kept.match(key, { ignoreSearch: true })
    if (hit) return hit
    throw error
  }
}
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return
  e.respondWith(/\\/models\\/[^/]+$/.test(url.pathname) ? model(e) : file(e))
})
async function keep() {
  const kept = await caches.open(MODELS)
  for (const name of NAMES) {
    if (await kept.match(name)) continue
    // (one that does not come does not keep the others)
    const res = await fetch(name).catch(() => null)
    if (res?.ok) await kept.put(name, res)
  }
}
self.addEventListener('message', (e) => {
  if (e.data === 'keep') e.waitUntil(keep().catch(() => {}))
})
`
}

/** What lies beside the page of the site: the manifest, the icons and the service worker. */
export function appFiles(version: string, models: readonly string[]): Array<{ name: string; source: string | Uint8Array }> {
  return [
    { name: 'manifest.webmanifest', source: manifest() },
    { name: 'sw.js', source: serviceWorker(version, models) },
    ...ICON_FILES.map((name) => ({ name, source: readFileSync(new URL(`./icons/${name}`, import.meta.url)) })),
  ]
}
