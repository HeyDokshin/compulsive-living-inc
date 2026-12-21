// A generated building (one textured mesh, as Meshy makes them) made light enough for the game, without
// Blender: fewer triangles (meshoptimizer, keeping its UV seams), a coarser copy for far away, its colour
// and relief pictures shrunk to WebP (Pillow), no metal map, the buffers meshopt-compressed. Its lit windows
// light up at dusk and get shutters (tools/models/house_windows.py: a mask of zones, glass green `b`, shutters
// blue `c`, painted by the model's palette — see paintMaterial.ts).
//   node tools/models/house_glb.mjs in.glb out.glb [triangles = 14000] [texture px = 1024] [far share = 0.25] [options JSON]
// Options: those of house_windows.py, and `dropBase: true` — leave out the slab the building stands on.
// The file has two nodes: `house` and `house_lod`. Front (the door) stays at +z, as the source has it.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'

/** Finding the slab: its top lies in the lowest share of the building, found in so many height steps; what faces
 * up at least this much is flat; the cut is a little above its top (a share of the height: the slab's own bumps). */
const BASE_LOW = 0.15
const BASE_BINS = 30
const BASE_UP = 0.8
const BASE_SPARE = 0.008
/** Crumbs of the slab: pieces lower than this share of the height above the cut and narrower than this share. */
const CRUMB_HIGH = 0.12
const CRUMB_WIDE = 0.09
/** The house's own ground: as wide as it is between these shares of its height, and this share more around. */
const FOOT_AT = [0.2, 0.35]
const FOOT_MARGIN = 0.02
const [src, out, tris = '14000', px = '1024', farShare = '0.25', windowOpts = '{}'] = process.argv.slice(2)
if (!src || !out) throw new Error('usage: node tools/models/house_glb.mjs in.glb out.glb [triangles] [texture px] [far share] [windows options]')

const glb = readFileSync(src)
const jsonLen = glb.readUInt32LE(12)
const json = JSON.parse(glb.subarray(20, 20 + jsonLen).toString('utf8'))
const binStart = 20 + jsonLen + 8
const bin = glb.subarray(binStart, binStart + glb.readUInt32LE(20 + jsonLen))
const view = (i) => {
  const v = json.bufferViews[i]
  return bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength)
}
const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }
const TYPES = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }
/** An accessor as a tightly packed typed array. */
const read = (i) => {
  const a = json.accessors[i]
  const n = SIZES[a.type]
  const T = TYPES[a.componentType]
  const v = json.bufferViews[a.bufferView]
  const raw = view(a.bufferView)
  const stride = v.byteStride ?? n * T.BYTES_PER_ELEMENT
  const at = a.byteOffset ?? 0
  const outArr = new T(a.count * n)
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength)
  const get = { 5121: 'getUint8', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' }[a.componentType]
  for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) outArr[k * n + c] = dv[get](at + k * stride + c * T.BYTES_PER_ELEMENT, true)
  return outArr
}

const node = json.nodes.find((n) => n.mesh !== undefined)
if (node.matrix || node.rotation || node.scale || node.translation) throw new Error(`${src}: a moved node is not handled`)
const prim = json.meshes[node.mesh].primitives[0]
const position = read(prim.attributes.POSITION)
const normal = read(prim.attributes.NORMAL)
const uv = read(prim.attributes.TEXCOORD_0)
const count = position.length / 3
const index = dropBase(Uint32Array.from(read(prim.indices)), JSON.parse(windowOpts).dropBase)

/**
 * Pieces of the slab's top left lying about (pebbles, tufts): low and small pieces that touch nothing else go,
 * and whatever is low off the house's own ground.
 * A piece is what shares points (welded by place: the picture's seams split them).
 */
function dropCrumbs(ix, low, small, mid, margin) {
  const key = (v) => `${Math.round(position[v * 3] * 1e5)},${Math.round(position[v * 3 + 1] * 1e5)},${Math.round(position[v * 3 + 2] * 1e5)}`
  const place = new Map()
  const root = ix.map((_, k) => k)
  const find = (k) => (root[k] === k ? k : (root[k] = find(root[k])))
  for (let k = 0; k < ix.length; k++) {
    const p = key(ix[k])
    const other = place.get(p)
    if (other === undefined) place.set(p, k)
    else root[find(k)] = find(other)
  }
  // a triangle's corners are one piece
  for (let k = 0; k < ix.length; k += 3) {
    root[find(k + 1)] = find(k)
    root[find(k + 2)] = find(k)
  }
  const pieces = new Map()
  for (let k = 0; k < ix.length; k++) {
    const r = find(k)
    let b = pieces.get(r)
    if (!b) pieces.set(r, (b = { top: -Infinity, min: [Infinity, Infinity], max: [-Infinity, -Infinity] }))
    const v = ix[k]
    b.top = Math.max(b.top, position[v * 3 + 1])
    b.min = [Math.min(b.min[0], position[v * 3]), Math.min(b.min[1], position[v * 3 + 2])]
    b.max = [Math.max(b.max[0], position[v * 3]), Math.max(b.max[1], position[v * 3 + 2])]
  }
  const crumb = (b) => b.top < low && Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1]) < small
  // where the house stands: what it has halfway up its walls (no eaves there yet, no steps)
  const foot = [Infinity, Infinity, -Infinity, -Infinity]
  for (const v of ix) {
    const y = position[v * 3 + 1]
    if (y < mid[0] || y > mid[1]) continue
    foot[0] = Math.min(foot[0], position[v * 3])
    foot[1] = Math.min(foot[1], position[v * 3 + 2])
    foot[2] = Math.max(foot[2], position[v * 3])
    foot[3] = Math.max(foot[3], position[v * 3 + 2])
  }
  const out = []
  for (let k = 0; k < ix.length; k += 3) {
    const [a, b, c] = [ix[k], ix[k + 1], ix[k + 2]]
    const x = (position[a * 3] + position[b * 3] + position[c * 3]) / 3
    const z = (position[a * 3 + 2] + position[b * 3 + 2] + position[c * 3 + 2]) / 3
    const top = Math.max(position[a * 3 + 1], position[b * 3 + 1], position[c * 3 + 1])
    // low and off the house's ground: left over from the slab, whatever it is joined to
    const off = top < low && (x < foot[0] - margin || x > foot[2] + margin || z < foot[1] - margin || z > foot[3] + margin)
    if (!off && !crumb(pieces.get(find(k)))) out.push(a, b, c)
  }
  return out
}

/**
 * Without the slab the building stands on in the source (`dropBase` in the options): every triangle no higher
 * than the slab's top goes, so its walls stand on the game's own ground. The slab's top is the biggest flat
 * area facing up in the lowest part of the building. Prints how to keep the scale: the new `mesh.size` and how
 * far the least corner moved (voxels at the old scale, for the lamps).
 */
function dropBase(ix, drop) {
  if (!drop) return ix
  const tri = (k, c) => position[ix[k] * 3 + c]
  let lo = Infinity
  let hi = -Infinity
  for (let i = 1; i < count * 3; i += 3) {
    lo = Math.min(lo, position[i])
    hi = Math.max(hi, position[i])
  }
  // area facing up, by height, in the lowest part
  const bins = new Float64Array(BASE_BINS)
  const binOf = (y) => Math.floor(((y - lo) / ((hi - lo) * BASE_LOW)) * BASE_BINS)
  for (let k = 0; k < ix.length; k += 3) {
    const e1 = [0, 1, 2].map((c) => tri(k + 1, c) - tri(k, c))
    const e2 = [0, 1, 2].map((c) => tri(k + 2, c) - tri(k, c))
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
    const area = Math.hypot(...n) / 2
    if (n[1] / (2 * area + 1e-12) < BASE_UP) continue
    const b = binOf((tri(k, 1) + tri(k + 1, 1) + tri(k + 2, 1)) / 3)
    if (b >= 0 && b < BASE_BINS) bins[b] += area
  }
  const top = bins.indexOf(Math.max(...bins))
  const cut = lo + ((top + 1) / BASE_BINS) * (hi - lo) * BASE_LOW + (hi - lo) * BASE_SPARE
  const above = []
  for (let k = 0; k < ix.length; k += 3) if (Math.max(tri(k, 1), tri(k + 1, 1), tri(k + 2, 1)) > cut) above.push(ix[k], ix[k + 1], ix[k + 2])
  const kept = dropCrumbs(
    above,
    cut + (hi - lo) * CRUMB_HIGH,
    (hi - lo) * CRUMB_WIDE,
    FOOT_AT.map((f) => lo + (hi - lo) * f),
    (hi - lo) * FOOT_MARGIN,
  )
  const box = (list) => {
    const min = [Infinity, Infinity, Infinity]
    const max = [-Infinity, -Infinity, -Infinity]
    for (const v of list)
      for (let c = 0; c < 3; c++) {
        min[c] = Math.min(min[c], position[v * 3 + c])
        max[c] = Math.max(max[c], position[v * 3 + c])
      }
    return { min, max, side: Math.max(...max.map((m, c) => m - min[c])) }
  }
  const was = box(ix)
  // what reaches below the cut is lifted to it: the walls' foot is flat on the ground
  for (const v of kept) position[v * 3 + 1] = Math.max(position[v * 3 + 1], cut)
  const now = box(kept)
  console.log(
    `${src}: base dropped below ${cut.toFixed(3)}; to keep the scale, mesh.size × ${(now.side / was.side).toFixed(4)}; least corner moved by`,
    now.min.map((m, c) => +(m - was.min[c]).toFixed(4)),
    `(source units; longest side was ${was.side.toFixed(4)})`,
  )
  return Uint32Array.from(kept)
}

await MeshoptSimplifier.ready
await MeshoptEncoder.ready
// UVs weigh most (a seam must not tear the picture), normals some (a crease stays a crease)
const attrs = new Float32Array(count * 5)
for (let i = 0; i < count; i++) {
  attrs.set(normal.subarray(i * 3, i * 3 + 3), i * 5)
  attrs.set(uv.subarray(i * 2, i * 2 + 2), i * 5 + 3)
}
const weights = [0.5, 0.5, 0.5, 1.5, 1.5]
/** How far (a share of the building's size) the simplified surface may stray: close up, and for the far copy. */
const NEAR_ERROR = 0.02
const FAR_ERROR = 0.2
const simplify = (target, error, flags) => {
  const [ix] = MeshoptSimplifier.simplifyWithAttributes(index, position, 3, attrs, 5, weights, null, Math.min(index.length, target * 3), error, flags)
  return ix
}
const near = simplify(Number(tris), NEAR_ERROR, [])
// far away a seam may close up: the picture there is a few pixels across
const far = simplify(Math.round(Number(tris) * Number(farShare)), FAR_ERROR, ['Permissive'])

/** Only the points a set of triangles uses, renumbered. */
function compact(ix) {
  const map = new Int32Array(count).fill(-1)
  const keep = []
  const outIx = new Uint32Array(ix.length)
  for (let k = 0; k < ix.length; k++) {
    let m = map[ix[k]]
    if (m < 0) {
      m = map[ix[k]] = keep.length
      keep.push(ix[k])
    }
    outIx[k] = m
  }
  const pick = (a, n) => {
    const o = new Float32Array(keep.length * n)
    keep.forEach((v, k) => o.set(a.subarray(v * n, v * n + n), k * n))
    return o
  }
  const picked = pick(uv, 2)
  // the picture got taller (the boards under it)
  for (let k = 1; k < picked.length; k += 2) picked[k] *= shutters.vScale
  const extra = shutters.index.length ? shutters : null
  if (!extra) return { index: outIx, position: pick(position, 3), normal: pick(normal, 3), uv: picked }
  const base = keep.length
  return {
    index: Uint32Array.from([...outIx, ...extra.index.map((k) => k + base)]),
    position: Float32Array.from([...pick(position, 3), ...extra.position.flat()]),
    normal: Float32Array.from([...pick(normal, 3), ...extra.normal.flat()]),
    uv: Float32Array.from([...picked, ...extra.uv.flat()]),
  }
}

// the pictures, smaller and with the shutters' boards under them, the mask of zones and the shutters (Python)
const dir = mkdtempSync(join(tmpdir(), 'house-'))
execFileSync('python3', ['-I', fileURLToPath(new URL('./house_windows.py', import.meta.url)), src, dir, px, windowOpts], { stdio: 'inherit' })
const color = readFileSync(join(dir, 'color.webp'))
const relief = json.materials[prim.material].normalTexture ? readFileSync(join(dir, 'normal.webp')) : null
const mask = readFileSync(join(dir, 'mask.webp'))
const shutters = JSON.parse(readFileSync(join(dir, 'shutters.json'), 'utf8'))

// a new file
const chunks = []
const views = []
const accessors = []
let offset = 0
const align = () => {
  const pad = (4 - (offset % 4)) % 4
  if (pad) {
    chunks.push(Buffer.alloc(pad))
    offset += pad
  }
}
/** Raw bytes as a buffer view (pictures). */
const putRaw = (buf) => {
  align()
  chunks.push(buf)
  views.push({ buffer: 0, byteOffset: offset, byteLength: buf.length })
  offset += buf.length
  return views.length - 1
}
/** An attribute or index array, meshopt-compressed, with the size it unpacks to in the fallback buffer. */
let fallback = 0
const putCompressed = (arr, n, mode, target, filter) => {
  const stride = arr.BYTES_PER_ELEMENT * n
  const items = arr.length / n
  const packed = Buffer.from(MeshoptEncoder.encodeGltfBuffer(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength), items, stride, mode))
  align()
  chunks.push(packed)
  const byteLength = items * stride
  views.push({
    buffer: 1,
    byteOffset: fallback,
    byteLength,
    ...(mode === 'ATTRIBUTES' ? { byteStride: stride } : {}),
    target,
    extensions: {
      EXT_meshopt_compression: {
        buffer: 0,
        byteOffset: offset,
        byteLength: packed.length,
        byteStride: stride,
        mode,
        count: items,
        ...(filter ? { filter } : {}),
      },
    },
  })
  offset += packed.length
  fallback += Math.ceil(byteLength / 4) * 4
  return views.length - 1
}
const meshOf = (ix) => {
  const m = compact(ix)
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  for (let k = 0; k < m.position.length; k++) {
    min[k % 3] = Math.min(min[k % 3], m.position[k])
    max[k % 3] = Math.max(max[k % 3], m.position[k])
  }
  const n = m.position.length / 3
  accessors.push({ bufferView: putCompressed(m.position, 3, 'ATTRIBUTES', 34962), componentType: 5126, count: n, type: 'VEC3', min, max })
  const POSITION = accessors.length - 1
  // normals: 8-bit octahedral (four bytes a point); picture coordinates: 16-bit, 0…1
  const oct = new Int8Array(MeshoptEncoder.encodeFilterOct(widen(m.normal), n, 4, 8).buffer)
  accessors.push({ bufferView: putCompressed(oct, 4, 'ATTRIBUTES', 34962, 'OCTAHEDRAL'), componentType: 5120, normalized: true, count: n, type: 'VEC3' })
  const NORMAL = accessors.length - 1
  const tex = new Uint16Array(n * 2)
  for (let k = 0; k < tex.length; k++) tex[k] = Math.round(Math.min(1, Math.max(0, m.uv[k])) * 65535)
  accessors.push({ bufferView: putCompressed(tex, 2, 'ATTRIBUTES', 34962), componentType: 5123, normalized: true, count: n, type: 'VEC2' })
  const attributes = { POSITION, NORMAL, TEXCOORD_0: accessors.length - 1 }
  accessors.push({ bufferView: putCompressed(m.index, 1, 'TRIANGLES', 34963), componentType: 5125, count: m.index.length, type: 'SCALAR' })
  return { primitives: [{ attributes, indices: accessors.length - 1, material: 0 }], triangles: m.index.length / 3 }
}
/** Three numbers a point as four (the octahedral filter reads four). */
function widen(a) {
  const o = new Float32Array((a.length / 3) * 4)
  for (let k = 0; k < a.length / 3; k++) o.set(a.subarray(k * 3, k * 3 + 3), k * 4)
  return o
}
for (let k = 0; k < uv.length; k++) if (uv[k] < -1e-3 || uv[k] > 1.001) throw new Error(`${src}: picture coordinates outside 0…1`)
const nearMesh = meshOf(near)
const farMesh = meshOf(far)
const colorView = putRaw(color)
const reliefView = relief && putRaw(relief)
const maskView = putRaw(mask)
align()
const body = Buffer.concat(chunks)

const images = [
  { bufferView: colorView, mimeType: 'image/webp' },
  { bufferView: maskView, mimeType: 'image/webp' },
]
if (relief) images.push({ bufferView: reliefView, mimeType: 'image/webp' })
const doc = {
  asset: { version: '2.0', generator: 'tools/models/house_glb.mjs' },
  extensionsUsed: ['EXT_meshopt_compression', 'EXT_texture_webp', 'KHR_mesh_quantization'],
  extensionsRequired: ['EXT_meshopt_compression', 'EXT_texture_webp', 'KHR_mesh_quantization'],
  scene: 0,
  scenes: [{ nodes: [0, 1] }],
  nodes: [
    // how light its zones are in the picture (linear), to paint them evenly
    { name: 'house', mesh: 0, extras: { mean: shutters.mean } },
    { name: 'house_lod', mesh: 1, extras: { mean: shutters.mean } },
  ],
  meshes: [{ primitives: nearMesh.primitives }, { primitives: farMesh.primitives }],
  materials: [
    {
      name: 'house',
      // the mask of zones rides as the roughness picture, as in the furniture packs
      pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 1 }, metallicFactor: 0, roughnessFactor: 1 },
      ...(relief ? { normalTexture: { index: 2 } } : {}),
    },
  ],
  textures: images.map((_, i) => ({ source: i, extensions: { EXT_texture_webp: { source: i } } })),
  images,
  accessors,
  bufferViews: views,
  buffers: [{ byteLength: body.length }, { byteLength: fallback, extensions: { EXT_meshopt_compression: { fallback: true } } }],
}
let text = Buffer.from(JSON.stringify(doc))
text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)])
const head = Buffer.alloc(12)
head.write('glTF', 0)
head.writeUInt32LE(2, 4)
head.writeUInt32LE(12 + 8 + text.length + 8 + body.length, 8)
const chunkHead = (len, type) => {
  const b = Buffer.alloc(8)
  b.writeUInt32LE(len, 0)
  b.write(type, 4)
  return b
}
writeFileSync(out, Buffer.concat([head, chunkHead(text.length, 'JSON'), text, chunkHead(body.length, 'BIN\0'), body]))
console.log(
  `${out}: ${nearMesh.triangles} triangles (far ${farMesh.triangles}), pictures ${color.length + mask.length + (relief?.length ?? 0)} B, ${(12 + 16 + text.length + body.length) / 1e6} MB`,
)
