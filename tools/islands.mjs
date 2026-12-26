/**
 * Islands as the generator makes them, side by side as maps, without starting the game: what a change to the generator
 * does to many seeds at a glance.
 *
 *   node tools/islands.mjs [--seeds 1-24] [--chunks 10] [--cols 6] [--scale 2] [--zones] [--out islands.png]
 *
 * --zones paints what each part of the land is instead of what it is made of. Dark lines are cliffs, white rings
 * landmarks (the big one double), the red dot is the shore one lands on.
 */
import { writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { deflateSync } from 'node:zlib'
import { createServer } from 'vite'

const { values: opt } = parseArgs({
  options: {
    seeds: { type: 'string', default: '1-24' },
    chunks: { type: 'string', default: '10' },
    cols: { type: 'string', default: '6' },
    scale: { type: 'string', default: '2' },
    zones: { type: 'boolean', default: false },
    out: { type: 'string', default: 'islands.png' },
  },
})
const seeds = opt.seeds.split(',').flatMap((part) => {
  const [a, b = a] = part.split('-').map(Number)
  return Array.from({ length: b - a + 1 }, (_, i) => a + i)
})

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const server = await createServer({
  root,
  server: { middlewareMode: true, hmr: false, watch: null },
  appType: 'custom',
  logLevel: 'error',
  optimizeDeps: { noDiscovery: true },
})
const { Config, STEPS, ZONES } = await server.ssrLoadModule('/src/plugins/terrain/gen.ts')
const { genContext } = await server.ssrLoadModule('/src/engine/world/WorldGen.ts')
const { VoxelWorld } = await server.ssrLoadModule('/src/engine/world/VoxelWorld.ts')

const GROUND = {
  'core:grass': [111, 176, 74],
  'core:dirt': [165, 119, 76],
  'core:sand': [234, 217, 164],
  'core:cliff': [158, 124, 96],
  'core:stone': [160, 162, 168],
}
const ZONE = {
  none: [200, 200, 200],
  green: [196, 226, 128],
  meadow: [236, 188, 214],
  wood: [52, 112, 58],
  orchard: [238, 164, 92],
  wetland: [112, 158, 140],
  heights: [168, 156, 148],
  dunes: [240, 224, 160],
}
/** The digits of a seed's number, three dots wide: a row of dots per figure. */
const ROWS = ['75557', '26227', '71747', '71717', '55711', '74717', '74757', '71122', '75757', '75717']

const cfg = Config.parse({})
const N = Number(opt.chunks) * 16
const S = Number(opt.scale)
const cols = Math.min(seeds.length, Number(opt.cols))
const W = cols * N * S
const H = Math.ceil(seeds.length / cols) * N * S
const px = new Uint8Array(W * H * 3)
const dot = (x, y, c) => x >= 0 && y >= 0 && x < W && y < H && px.set(c, (x + y * W) * 3)

for (const [n, seed] of seeds.entries()) {
  const ctx = genContext(new VoxelWorld(), { seed, chunksX: N / 16, chunksZ: N / 16, height: 32 })
  const t0 = performance.now()
  for (const s of STEPS) s.run(ctx, cfg)
  const ms = performance.now() - t0
  const t = ctx.data.terrain
  const [ox, oy] = [(n % cols) * N * S, Math.floor(n / cols) * N * S]
  for (let z = 0; z < N; z++)
    for (let x = 0; x < N; x++) {
      const i = x + z * N
      const up = t.tier[i] > 0
      let c
      if (t.bridge[i]) c = [196, 128, 62]
      else if (ctx.waterMap[i] > ctx.heightMap[i])
        c = t.land[i] ? (t.river[i] === 2 ? [70, 150, 226] : [88, 182, 238]) : ctx.sea - ctx.heightMap[i] < 3 ? [66, 156, 208] : [43, 127, 192]
      else {
        c = opt.zones ? ZONE[ZONES[t.plan.zones[i]]] : GROUND[ctx.surface[i]]
        if (up) c = c.map((v) => Math.min(255, v * 0.8 + 62))
      }
      for (let b = 0; b < S; b++) for (let a = 0; a < S; a++) dot(ox + x * S + a, oy + z * S + b, c)
      const line = [92, 66, 44]
      if (up && !(t.tier[i + N] > 0)) for (let a = 0; a < S; a++) dot(ox + x * S + a, oy + z * S + S - 1, line)
      if (up && !(t.tier[i + 1] > 0)) for (let b = 0; b < S; b++) dot(ox + x * S + S - 1, oy + z * S + b, line)
      if (up && !(t.tier[i - N] > 0)) for (let a = 0; a < S; a++) dot(ox + x * S + a, oy + z * S, line)
      if (up && !(t.tier[i - 1] > 0)) for (let b = 0; b < S; b++) dot(ox + x * S, oy + z * S + b, line)
    }
  t.plan.landmarks.forEach((l, k) => {
    for (const r of k ? [l.r] : [l.r, l.r + 1.2])
      for (let a = 0; a < 360; a += 1)
        dot(Math.round(ox + (l.x + 0.5 + Math.cos(a / 57.3) * r) * S), Math.round(oy + (l.z + 0.5 + Math.sin(a / 57.3) * r) * S), [255, 255, 255])
  })
  for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) dot(ox + t.plan.landing.x * S + a, oy + t.plan.landing.z * S + b, [230, 60, 50])
  ;[...String(seed)].forEach((ch, k) => {
    ;[...ROWS[Number(ch)]].forEach((row, y) => {
      for (let x = 0; x < 3; x++)
        if (Number(row) & (4 >> x))
          for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) dot(ox + 8 + (k * 4 + x) * 3 + a, oy + 8 + y * 3 + b, [255, 255, 255])
    })
  })
  const faults = Object.entries(t.plan.faults).map(([k, v]) => `${k} ${v}`)
  console.log(
    `${seed}: ${t.plan.silhouette}, ${t.plan.landmarks.map((l) => l.kind).join(' + ')}; ${ms.toFixed(0)} ms, bridges ${t.bridgesBuilt}, regions ${t.regions}${faults.length ? `; faults: ${faults.join(', ')}` : ''}`,
  )
}
await server.close()

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
  return n >>> 0
})
const crc = (b) => ~b.reduce((c, v) => TABLE[(c ^ v) & 255] ^ (c >>> 8), ~0) >>> 0
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data])
  const out = Buffer.alloc(body.length + 8)
  out.writeUInt32BE(data.length)
  body.copy(out, 4)
  out.writeUInt32BE(crc(body), body.length + 4)
  return out
}
const raw = Buffer.alloc((W * 3 + 1) * H)
for (let y = 0; y < H; y++) Buffer.from(px.buffer, y * W * 3, W * 3).copy(raw, y * (W * 3 + 1) + 1)
const head = Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 8, 2, 0, 0, 0])
head.writeUInt32BE(W, 0)
head.writeUInt32BE(H, 4)
writeFileSync(
  opt.out,
  Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]),
)
console.log(opt.out)
