// Things nobody draws any more taken out of a pack: their nodes, meshes and data; the picture all share stays as it is.
// node tools/models/drop_nodes.mjs pack.glb name [name…]
import { readFileSync, writeFileSync } from 'node:fs'

const [file, ...gone] = process.argv.slice(2)
if (!file || !gone.length) throw new Error('usage: node tools/models/drop_nodes.mjs pack.glb name [name…]')
const MESHOPT = 'EXT_meshopt_compression'

const glb = readFileSync(file)
const length = glb.readUInt32LE(12)
const json = JSON.parse(glb.subarray(20, 20 + length).toString('utf8'))
const bin = glb.subarray(20 + length + 8)

const missing = gone.filter((name) => !json.nodes.some((n) => n.name === name))
if (missing.length) throw new Error(`no such node: ${missing.join(', ')}`)

/** Those of a list still wanted, in order; old number → new one. */
const keep = (list, wanted) => {
  const at = new Map()
  const left = list.filter((_, i) => wanted.has(i) && at.set(i, at.size))
  return [left, at]
}
const [nodes, nodeAt] = keep(json.nodes, new Set(json.nodes.flatMap((n, i) => (gone.includes(n.name) ? [] : [i]))))
for (const s of json.scenes) s.nodes = s.nodes.filter((i) => nodeAt.has(i)).map((i) => nodeAt.get(i))
const [meshes, meshAt] = keep(json.meshes, new Set(nodes.map((n) => n.mesh)))
for (const n of nodes) n.mesh = meshAt.get(n.mesh)
const prims = meshes.flatMap((m) => m.primitives)
const [accessors, accessorAt] = keep(json.accessors, new Set(prims.flatMap((p) => [p.indices, ...Object.values(p.attributes)])))
for (const p of prims) {
  p.indices = accessorAt.get(p.indices)
  for (const [name, i] of Object.entries(p.attributes)) p.attributes[name] = accessorAt.get(i)
}
const [views, viewAt] = keep(json.bufferViews, new Set([...accessors, ...json.images].map((a) => a.bufferView)))
for (const a of [...accessors, ...json.images]) a.bufferView = viewAt.get(a.bufferView)

const parts = []
let end = 0
/** Where unpacked data would lie, had it been stored unpacked. */
let loose = 0
for (const v of views) {
  const packed = v.extensions?.[MESHOPT]
  const own = packed ?? v
  parts.push(bin.subarray(own.byteOffset ?? 0, (own.byteOffset ?? 0) + own.byteLength))
  own.byteOffset = end
  end += own.byteLength
  const pad = -end & 3
  parts.push(Buffer.alloc(pad))
  end += pad
  if (packed) {
    v.byteOffset = loose
    loose += (v.byteLength + 3) & ~3
  }
}
json.buffers[0].byteLength = end
if (json.buffers[1]) json.buffers[1].byteLength = loose
Object.assign(json, { nodes, meshes, accessors, bufferViews: views })

const text = Buffer.from(JSON.stringify(json))
const head = Buffer.concat([text, Buffer.alloc(-text.length & 3, ' ')])
const chunk = (size, type) => {
  const b = Buffer.alloc(8)
  b.writeUInt32LE(size, 0)
  b.write(type, 4, 'latin1')
  return b
}
const start = Buffer.alloc(12)
start.write('glTF', 0, 'latin1')
start.writeUInt32LE(2, 4)
start.writeUInt32LE(28 + head.length + end, 8)
writeFileSync(file, Buffer.concat([start, chunk(head.length, 'JSON'), head, chunk(end, 'BIN\0'), ...parts]))
console.log(`${file}: ${nodes.map((n) => n.name).join(', ')}; ${(glb.length / 1024).toFixed(0)} → ${((28 + head.length + end) / 1024).toFixed(0)} KB`)
