/**
 * The game as an app installed from its page (GitHub Pages): a web app manifest, icons with the
 * game's logo (tools/icons) and a service worker that keeps a copy of the game
 * for playing without a network. Emitted next to dist/index.html by the build; the one-file game
 * opened from disk doesn't use them. Pure parts are tested in tests/engine/session/pwa.test.ts.
 */
import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'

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

/** Files the service worker keeps for playing without a network. */
export const OFFLINE_FILES = ['./', './index.html', './manifest.webmanifest', ...ICON_FILES.map((f) => `./${f}`)]

/**
 * The service worker: the game's own files come from the network when there is one (and the copy is
 * refreshed), else from the copy. Other sites (the weather) are not touched: without a network the
 * game uses its own weather.
 */
export function serviceWorker(version: string): string {
  return `// Compulsive Living ${version}: keeps a copy of the game for playing without a network.
const CACHE = 'compulsive-living-${version}'
const FILES = ${JSON.stringify(OFFLINE_FILES)}
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('compulsive-living-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})
self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone()
          caches.open(CACHE).then((c) => c.put(req, copy))
        }
        return res
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match('./index.html'))),
  )
})
`
}

/** Vite plugin (build only): writes the manifest, icons and service worker next to index.html. */
export function pwa(version: string): Plugin {
  return {
    name: 'cl-pwa',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: manifest() })
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: serviceWorker(version) })
      for (const f of ICON_FILES) this.emitFile({ type: 'asset', fileName: f, source: readFileSync(new URL(`./icons/${f}`, import.meta.url)) })
    },
  }
}
