// Lighter copies of the things in a pack, for quick graphics and from afar (needs Blender):
// node tools/models/light_copies.mjs pack.glb out.glb share name[,name…] [blender]
// Each of the named gets a `<name>_lod` of that share of its triangles, with the same picture; the things themselves and
// the picture stay as they are in the file. (meshoptimizer comes with the types of three)
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MeshoptDecoder } from 'meshoptimizer'

const [src, out, share, names, blender = '/Applications/Blender.app/Contents/MacOS/Blender'] = process.argv.slice(2)
if (!names) throw new Error('usage: node tools/models/light_copies.mjs pack.glb out.glb share name[,name…] [blender]')
await MeshoptDecoder.ready

const KINDS = { 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }
const PARTS = { SCALAR: 1, VEC2: 2, VEC3: 3 }

function open(path) {
  const glb = readFileSync(path)
  const jsonLen = glb.readUInt32LE(12)
  const json = JSON.parse(glb.subarray(20, 20 + jsonLen).toString('utf8'))
  return { json, bin: glb.subarray(28 + jsonLen, 28 + jsonLen + json.buffers[0].byteLength) }
}

/** Numbers of an accessor (unpacked, if the pack is compressed). */
function read({ json, bin }, i) {
  const a = json.accessors[i]
  const Kind = KINDS[a.componentType]
  const v = json.bufferViews[a.bufferView]
  if (!Kind || a.byteOffset || (v.byteStride && v.byteStride !== PARTS[a.type] * Kind.BYTES_PER_ELEMENT))
    throw new Error('light_copies: corners laid out in a way not known here')
  const packed = v.extensions?.EXT_meshopt_compression
  const from = packed ?? v
  let data = Uint8Array.from(bin.subarray(from.byteOffset ?? 0, (from.byteOffset ?? 0) + from.byteLength))
  if (packed) {
    const plain = new Uint8Array(packed.count * packed.byteStride)
    MeshoptDecoder.decodeGltfBuffer(plain, packed.count, packed.byteStride, data, packed.mode, packed.filter)
    data = plain
  }
  return new Kind(data.buffer, 0, a.count * PARTS[a.type])
}

/** Adds data to the end of a file's binary part. */
class Pack {
  constructor(json, bin) {
    this.json = json
    this.chunks = [bin]
    this.size = bin.length
  }
  add(array, accessor, target) {
    const pad = (4 - (this.size % 4)) % 4
    if (pad) (this.chunks.push(Buffer.alloc(pad)), (this.size += pad))
    const data = Buffer.from(array.buffer, array.byteOffset, array.byteLength)
    this.json.bufferViews.push({ buffer: 0, byteOffset: this.size, byteLength: data.length, target })
    this.chunks.push(data)
    this.size += data.length
    return this.json.accessors.push({ ...accessor, bufferView: this.json.bufferViews.length - 1 }) - 1
  }
  /** A thing like one of `file`, under another name. */
  copy(file, node, name, material) {
    const prim = file.json.meshes[node.mesh].primitives[0]
    const put = (i, target) => {
      const { componentType, count, type, min, max } = file.json.accessors[i]
      return this.add(read(file, i), { componentType, count, type, ...(min ? { min, max } : {}) }, target)
    }
    const attributes = Object.fromEntries(Object.entries(prim.attributes).map(([k, i]) => [k, put(i, 34962)]))
    this.json.meshes.push({ name, primitives: [{ attributes, indices: put(prim.indices, 34963), ...(material === undefined ? {} : { material }) }] })
    const { translation, rotation, scale } = node
    this.json.nodes.push(JSON.parse(JSON.stringify({ name, mesh: this.json.meshes.length - 1, translation, rotation, scale })))
    this.json.scenes[0].nodes.push(this.json.nodes.length - 1)
    return file.json.accessors[prim.indices].count / 3
  }
  save(path) {
    const tail = (4 - (this.size % 4)) % 4
    if (tail) (this.chunks.push(Buffer.alloc(tail)), (this.size += tail))
    this.json.buffers[0].byteLength = this.size
    let text = Buffer.from(JSON.stringify(this.json))
    if (text.length % 4) text = Buffer.concat([text, Buffer.alloc(4 - (text.length % 4), 0x20)])
    const head = Buffer.alloc(20)
    head.write('glTF', 0, 'latin1')
    head.writeUInt32LE(2, 4)
    head.writeUInt32LE(28 + text.length + this.size, 8)
    head.writeUInt32LE(text.length, 12)
    head.write('JSON', 16, 'latin1')
    const mid = Buffer.alloc(8)
    mid.writeUInt32LE(this.size, 0)
    mid.write('BIN\0', 4, 'latin1')
    writeFileSync(path, Buffer.concat([head, text, mid, ...this.chunks]))
  }
}

const pack = open(src)
const things = names.split(',').map((name) => {
  if (pack.json.nodes.some((n) => n.name === `${name}_lod`)) throw new Error(`light_copies: ${name} has a copy already`)
  const node = pack.json.nodes.find((n) => n.name === name)
  if (!node) throw new Error(`light_copies: no ${name} in ${src}`)
  return node
})
const dir = mkdtempSync(join(tmpdir(), 'light-'))
const plain = new Pack(
  { asset: { version: '2.0' }, buffers: [{}], bufferViews: [], accessors: [], meshes: [], nodes: [], scenes: [{ nodes: [] }], scene: 0 },
  Buffer.alloc(0),
)
const was = new Map(things.map((n) => [n.name, plain.copy(pack, n, n.name)]))
plain.save(join(dir, 'plain.glb'))
const script = fileURLToPath(new URL('./light_copies.py', import.meta.url))
execFileSync(blender, ['-b', '--factory-startup', '-P', script, '--', join(dir, 'plain.glb'), join(dir, 'light.glb'), share], { stdio: 'ignore' })

const light = open(join(dir, 'light.glb'))
const result = new Pack(pack.json, pack.bin)
for (const n of light.json.nodes.filter((n) => n.mesh !== undefined)) {
  const own = things.find((t) => t.name === n.name)
  const now = result.copy(light, n, `${n.name}_lod`, pack.json.meshes[own.mesh].primitives[0].material)
  console.log(`${n.name}: ${was.get(n.name)} → ${now} triangles`)
}
result.save(out)
