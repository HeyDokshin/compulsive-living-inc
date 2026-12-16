// A single generated thing (one mesh, as Meshy makes them) made light enough for the game, without Blender:
// one node with the given name, its own picture shrunk (macOS `sips`), no relief or metal maps.
// node tools/models/slim_glb.mjs in.glb out.glb name [texture px = 512]
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const [src, out, name, px = '512'] = process.argv.slice(2)
if (!src || !out || !name) throw new Error('usage: node tools/models/slim_glb.mjs in.glb out.glb name [texture px]')

const glb = readFileSync(src)
const jsonLen = glb.readUInt32LE(12)
const json = JSON.parse(glb.subarray(20, 20 + jsonLen).toString('utf8'))
const binStart = 20 + jsonLen + 8
const bin = glb.subarray(binStart, binStart + glb.readUInt32LE(20 + jsonLen))
const view = (i) => {
  const v = json.bufferViews[i]
  return bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength)
}

const prim = json.meshes[json.nodes.find((n) => n.mesh !== undefined).mesh].primitives[0]
const mat = json.materials[prim.material]
const colorImage = json.images[json.textures[mat.pbrMetallicRoughness.baseColorTexture.index].source]

// the picture, smaller
const dir = mkdtempSync(join(tmpdir(), 'slim-'))
const ext = colorImage.mimeType === 'image/png' ? 'png' : 'jpg'
writeFileSync(join(dir, `in.${ext}`), view(colorImage.bufferView))
execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '82', '-Z', px, join(dir, `in.${ext}`), '--out', join(dir, 'out.jpg')], {
  stdio: 'ignore',
})
const picture = readFileSync(join(dir, 'out.jpg'))

// a new file: the mesh's own attributes, the picture
const chunks = []
const views = []
let offset = 0
const put = (buf, target) => {
  const pad = (4 - (offset % 4)) % 4
  if (pad) (chunks.push(Buffer.alloc(pad)), (offset += pad))
  views.push({ buffer: 0, byteOffset: offset, byteLength: buf.length, ...(target ? { target } : {}) })
  chunks.push(buf)
  offset += buf.length
  return views.length - 1
}
const accessors = []
const copy = (index, target) => {
  const a = json.accessors[index]
  const { byteOffset = 0, ...rest } = a
  const v = json.bufferViews[a.bufferView]
  const size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type] * { 5121: 1, 5123: 2, 5125: 4, 5126: 4 }[a.componentType]
  const stride = v.byteStride ?? size
  const raw = view(a.bufferView)
  const data = Buffer.alloc(a.count * size)
  for (let i = 0; i < a.count; i++) raw.copy(data, i * size, byteOffset + i * stride, byteOffset + i * stride + size)
  accessors.push({ ...rest, bufferView: put(data, target) })
  return accessors.length - 1
}
const attributes = {}
for (const k of ['POSITION', 'NORMAL', 'TEXCOORD_0']) if (prim.attributes[k] !== undefined) attributes[k] = copy(prim.attributes[k], 34962)
const indices = copy(prim.indices, 34963)
const image = put(picture)

const outJson = {
  asset: { version: '2.0', generator: 'slim_glb.mjs' },
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [{ name, mesh: 0 }],
  meshes: [{ name, primitives: [{ attributes, indices, material: 0 }] }],
  materials: [{ name, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 1 }, doubleSided: true }],
  textures: [{ source: 0, sampler: 0 }],
  samplers: [{ magFilter: 9729, minFilter: 9987 }],
  images: [{ mimeType: 'image/jpeg', bufferView: image }],
  accessors,
  bufferViews: views,
  buffers: [{ byteLength: offset }],
}
const binOut = Buffer.concat(chunks)
const binPad = Buffer.concat([binOut, Buffer.alloc((4 - (binOut.length % 4)) % 4)])
let jsonBuf = Buffer.from(JSON.stringify(outJson))
jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc((4 - (jsonBuf.length % 4)) % 4, 0x20)])
const header = Buffer.alloc(12)
header.writeUInt32LE(0x46546c67, 0)
header.writeUInt32LE(2, 4)
header.writeUInt32LE(12 + 8 + jsonBuf.length + 8 + binPad.length, 8)
const chunk = (buf, type) => {
  const h = Buffer.alloc(8)
  h.writeUInt32LE(buf.length, 0)
  h.writeUInt32LE(type, 4)
  return Buffer.concat([h, buf])
}
writeFileSync(out, Buffer.concat([header, chunk(jsonBuf, 0x4e4f534a), chunk(binPad, 0x004e4942)]))
console.log(`${out}: ${(header.readUInt32LE(8) / 1024).toFixed(0)} KB`)
