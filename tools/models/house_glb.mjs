// A generated building (one textured mesh, as Meshy makes them) made light enough for the game, without
// Blender: fewer triangles (meshoptimizer, keeping its UV seams), a coarser copy for far away, its colour
// and relief pictures shrunk to WebP (Pillow), no metal map, the buffers meshopt-compressed.
//   node tools/models/house_glb.mjs in.glb out.glb [triangles = 14000] [texture px = 1024] [far share = 0.25]
// The file has two nodes: `house` and `house_lod`. Front (the door) stays at +z, as the source has it.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'

const [src, out, tris = '14000', px = '1024', farShare = '0.25'] = process.argv.slice(2)
if (!src || !out) throw new Error('usage: node tools/models/house_glb.mjs in.glb out.glb [triangles] [texture px] [far share]')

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
const index = Uint32Array.from(read(prim.indices))
const count = position.length / 3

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
  return { index: outIx, position: pick(position, 3), normal: pick(normal, 3), uv: pick(uv, 2) }
}

// the pictures, smaller (Pillow; the metal map is left out: the game draws matte)
const mat = json.materials[prim.material]
const dir = mkdtempSync(join(tmpdir(), 'house-'))
const shrink = (texture, name) => {
  const image = json.images[json.textures[texture.index].source]
  const ext = image.mimeType === 'image/png' ? 'png' : 'jpg'
  writeFileSync(join(dir, `${name}.${ext}`), view(image.bufferView))
  execFileSync('python3', [
    '-c',
    'import sys; from PIL import Image; Image.open(sys.argv[1]).convert("RGB").resize((int(sys.argv[3]),) * 2, Image.LANCZOS).save(sys.argv[2], "WEBP", quality=82, method=6)',
    join(dir, `${name}.${ext}`),
    join(dir, `${name}.webp`),
    px,
  ])
  return readFileSync(join(dir, `${name}.webp`))
}
const color = shrink(mat.pbrMetallicRoughness.baseColorTexture, 'color')
const relief = mat.normalTexture ? shrink(mat.normalTexture, 'normal') : null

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
align()
const body = Buffer.concat(chunks)

const images = [{ bufferView: colorView, mimeType: 'image/webp' }]
if (relief) images.push({ bufferView: reliefView, mimeType: 'image/webp' })
const doc = {
  asset: { version: '2.0', generator: 'tools/models/house_glb.mjs' },
  extensionsUsed: ['EXT_meshopt_compression', 'EXT_texture_webp', 'KHR_mesh_quantization'],
  extensionsRequired: ['EXT_meshopt_compression', 'EXT_texture_webp', 'KHR_mesh_quantization'],
  scene: 0,
  scenes: [{ nodes: [0, 1] }],
  nodes: [
    { name: 'house', mesh: 0 },
    { name: 'house_lod', mesh: 1 },
  ],
  meshes: [{ primitives: nearMesh.primitives }, { primitives: farMesh.primitives }],
  materials: [
    {
      name: 'house',
      pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.85 },
      ...(relief ? { normalTexture: { index: 1 } } : {}),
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
  `${out}: ${nearMesh.triangles} triangles (far ${farMesh.triangles}), pictures ${color.length + (relief?.length ?? 0)} B, ${(12 + 16 + text.length + body.length) / 1e6} MB`,
)
