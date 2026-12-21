/**
 * The game as an app installed from its page (GitHub Pages): a web app manifest, icons drawn here
 * (no image files to keep in the repository) and a service worker that keeps a copy of the game
 * for playing without a network. Emitted next to dist/index.html by the build; the one-file game
 * opened from disk doesn't use them. Pure parts are tested in tests/engine/session/pwa.test.ts.
 */
import { deflateSync } from 'node:zlib'
import type { Plugin } from 'vite'

export const ICON_SIZES = [192, 512] as const

const COLORS = {
  sky: [159, 211, 230],
  skyTop: [196, 232, 242],
  sea: [104, 178, 210],
  sand: [241, 220, 160],
  grass: [124, 196, 127],
  crown: [79, 158, 90],
  trunk: [139, 98, 66],
} as const

type Rgb = readonly [number, number, number]

/** The icon: an island with a round tree on a calm sea, full bleed (the system rounds the corners). */
export function iconPixels(size: number): Uint8Array {
  const px = new Uint8Array(size * size * 4)
  const SS = 4 // samples per pixel side (smooth edges)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0
      let g = 0
      let b = 0
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const c = iconColor((x + (sx + 0.5) / SS) / size, (y + (sy + 0.5) / SS) / size)
          r += c[0]
          g += c[1]
          b += c[2]
        }
      }
      const i = (x + y * size) * 4
      const n = SS * SS
      px[i] = Math.round(r / n)
      px[i + 1] = Math.round(g / n)
      px[i + 2] = Math.round(b / n)
      px[i + 3] = 255
    }
  }
  return px
}

/** Color at (u, v) in [0, 1]², v down. Everything important stays in the middle 80% (maskable safe zone). */
function iconColor(u: number, v: number): Rgb {
  const inEllipse = (cx: number, cy: number, rx: number, ry: number) => ((u - cx) / rx) ** 2 + ((v - cy) / ry) ** 2 <= 1
  // tree: round crown over a trunk
  if (inEllipse(0.5, 0.4, 0.15, 0.15)) return COLORS.crown
  if (Math.abs(u - 0.5) < 0.035 && v > 0.45 && v < 0.62) return COLORS.trunk
  // island: grass on a ring of sand, seen a little from above
  if (inEllipse(0.5, 0.63, 0.28, 0.1)) return COLORS.grass
  if (inEllipse(0.5, 0.65, 0.33, 0.13)) return COLORS.sand
  if (v > 0.62) return COLORS.sea
  return mix(COLORS.skyTop, COLORS.sky, v / 0.62)
}

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** RGBA pixels → PNG file. */
export function encodePng(width: number, height: number, rgba: Uint8Array): Uint8Array {
  const raw = new Uint8Array((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0 // no filter
    raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1)
  }
  const ihdr = new Uint8Array(13)
  const dv = new DataView(ihdr.buffer)
  dv.setUint32(0, width)
  dv.setUint32(4, height)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  const chunks = [chunk('IHDR', ihdr), chunk('IDAT', new Uint8Array(deflateSync(raw))), chunk('IEND', new Uint8Array(0))]
  const sig = [137, 80, 78, 71, 13, 10, 26, 10]
  const out = new Uint8Array(sig.length + chunks.reduce((n, c) => n + c.length, 0))
  out.set(sig)
  let o = sig.length
  for (const c of chunks) {
    out.set(c, o)
    o += c.length
  }
  return out
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length)
  const dv = new DataView(out.buffer)
  dv.setUint32(0, data.length)
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i)
  out.set(data, 8)
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)))
  return out
}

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
        { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    null,
    2,
  )
}

/** Files the service worker keeps for playing without a network. */
export const OFFLINE_FILES = ['./', './index.html', './manifest.webmanifest', ...ICON_SIZES.map((s) => `./icon-${s}.png`)]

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
      for (const s of ICON_SIZES) this.emitFile({ type: 'asset', fileName: `icon-${s}.png`, source: encodePng(s, s, iconPixels(s)) })
    },
  }
}
