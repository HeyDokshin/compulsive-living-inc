/**
 * What lets the game be installed from its page and played without a network, made at build time
 * next to the one-file dist/index.html (which needs none of it: opened from disk it skips them):
 * a web manifest, a service worker that keeps the game for offline play and fetches updates in the
 * background, and app icons drawn here (no image files in the repository).
 */
import { deflateSync } from 'node:zlib'

export const ICON_SIZES = [192, 512] as const

export function manifest(version: string): string {
  return JSON.stringify(
    {
      name: 'Compulsive Living',
      short_name: 'Острова',
      description: 'Уютный остров: соседи, рыбалка, сад, дом и музей.',
      lang: 'ru',
      start_url: './',
      scope: './',
      display: 'fullscreen',
      orientation: 'any',
      background_color: '#2e2630',
      theme_color: '#7fcfb0',
      version,
      icons: ICON_SIZES.map((s) => ({ src: `icon-${s}.png`, sizes: `${s}x${s}`, type: 'image/png', purpose: 'any maskable' })),
    },
    null,
    2,
  )
}

/**
 * The service worker: on install it keeps the game's files; it answers from what it keeps (so the
 * game starts offline at once) and fetches a fresh copy behind the scenes for the next start. A new
 * version (its own cache name) replaces the old one and clears it.
 */
export function serviceWorker(version: string, files: readonly string[]): string {
  return `// Generated at build (tools/build/pwa.ts). Compulsive Living ${version}.
const CACHE = 'compulsive-living-${version}'
const FILES = ${JSON.stringify(['./', ...files])}
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('compulsive-living-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  )
})
self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return
  e.respondWith(
    caches.open(CACHE).then(async (c) => {
      const kept = await c.match(req, { ignoreSearch: true })
      const fresh = fetch(req)
        .then((res) => {
          if (res.ok) void c.put(req, res.clone())
          return res
        })
        .catch(() => kept)
      return kept ?? fresh
    }),
  )
})
`
}

/** An app icon: a little island with a tree in a sea-green rounded square (drawn 4× and scaled down). */
export function icon(size: number): Buffer {
  const ss = 4
  const n = size * ss
  const px = new Float32Array(size * size * 4)
  const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
  const sea = hex('#7fcfe0')
  const deep = hex('#5ab4d0')
  const sand = hex('#f6e2b8')
  const grass = hex('#8fd46a')
  const grassDark = hex('#6cb84e')
  const trunk = hex('#a8744a')
  const leaves = hex('#4fa65a')
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n
      const v = (y + 0.5) / n
      // rounded square (the maskable safe zone keeps the picture well inside)
      const r = 0.22
      const qx = Math.max(Math.abs(u - 0.5) - (0.5 - r), 0)
      const qy = Math.max(Math.abs(v - 0.5) - (0.5 - r), 0)
      if (Math.hypot(qx, qy) > r) continue
      let c = v > 0.5 ? deep.map((d, i) => d + (sea[i]! - d) * (1 - (v - 0.5) * 2)) : sea
      // the island: sand, then grass, a hill of darker grass
      const iy = (v - 0.62) / 0.16
      const ix = (u - 0.5) / 0.34
      const d = ix * ix + iy * iy
      if (d < 1) c = sand
      if (d < 0.7 && v < 0.66) c = grass
      if ((u - 0.4) ** 2 / 0.02 + (v - 0.6) ** 2 / 0.004 < 1) c = grassDark
      // the tree: a trunk and a round crown
      if (Math.abs(u - 0.58) < 0.025 && v > 0.42 && v < 0.6) c = trunk
      if (Math.hypot(u - 0.58, v - 0.38) < 0.1) c = leaves
      if (Math.hypot(u - 0.55, v - 0.35) < 0.035) c = grass
      const o = (Math.floor(y / ss) * size + Math.floor(x / ss)) * 4
      px[o]! += c[0]!
      px[o + 1]! += c[1]!
      px[o + 2]! += c[2]!
      px[o + 3]! += 255
    }
  const raw = Buffer.alloc(size * (size * 4 + 1))
  const k = ss * ss
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0 // no filter
    for (let x = 0; x < size; x++) {
      const o = (y * size + x) * 4
      const a = px[o + 3]! / k
      for (let i = 0; i < 3; i++) raw[y * (size * 4 + 1) + 1 + x * 4 + i] = a > 0 ? Math.round(px[o + i]! / (px[o + 3]! / 255)) : 0
      raw[y * (size * 4 + 1) + 1 + x * 4 + 3] = Math.round(a)
    }
  }
  return png(size, size, raw)
}

/** A PNG of 8-bit RGBA rows (each prefixed with its filter byte). */
export function png(w: number, h: number, rows: Buffer): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const t = Buffer.from(type, 'ascii')
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(Buffer.concat([t, data])))
    return Buffer.concat([len, t, data, crc])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))])
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(b: Buffer): number {
  let c = 0xffffffff
  for (const x of b) c = CRC[(c ^ x) & 0xff]! ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
