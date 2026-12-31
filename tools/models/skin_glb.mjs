// A character's file (glTF with a skin, packed with meshopt as rig_fit.py writes it): its mesh read and put back.
// Everything else in the file (skeleton, clips, pictures) is carried over byte for byte.
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'
import { PARTS } from './seams.mjs'

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready])

/** @typedef {import('./seams.mjs').Skin} Skin */
/** A view of the file and what it holds; `view.extensions` says that the data is packed. @typedef {{ view: any, data: Uint8Array }} Held */

/** @type {Record<string, string>} */
export const NAMES = { position: 'POSITION', normal: 'NORMAL', uv: 'TEXCOORD_0', joints: 'JOINTS_0', weights: 'WEIGHTS_0' }
/** @type {Record<number, Uint8ArrayConstructor | Uint16ArrayConstructor | Uint32ArrayConstructor | Float32ArrayConstructor>} */
export const KINDS = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }
/** @type {Record<string, number>} */
export const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }
export const EXT = 'EXT_meshopt_compression'

/**
 * A binary glTF: what it says and the data it speaks of.
 * @param {Uint8Array} bytes
 */
export function openGlb(bytes) {
  const file = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const length = file.readUInt32LE(12)
  return { json: JSON.parse(file.toString('utf8', 20, 20 + length)), bin: file.subarray(28 + length) }
}

/** The same of a character's file, with its only mesh. @param {Uint8Array} bytes */
export function openSkin(bytes) {
  const { json, bin } = openGlb(bytes)
  if (json.meshes?.length !== 1 || json.meshes[0].primitives.length !== 1) throw new Error('skin_glb: one mesh of one material expected')
  return { json, bin, prim: json.meshes[0].primitives[0] }
}

/**
 * The mesh of a character's file.
 * @param {Uint8Array} bytes
 * @returns {Skin}
 */
export function readSkin(bytes) {
  const { json, bin, prim } = openSkin(bytes)
  /** @param {number} i */
  const read = (i) => {
    const a = json.accessors[i]
    const view = json.bufferViews[a.bufferView]
    const Kind = KINDS[a.componentType]
    const size = SIZES[a.type]
    const packed = view.extensions?.[EXT]
    if (!Kind || !size || !packed || a.byteOffset || a.normalized || packed.byteStride !== size * Kind.BYTES_PER_ELEMENT)
      throw new Error('skin_glb: a mesh laid out in a way not known here')
    const from = packed.byteOffset ?? 0
    const plain = new Uint8Array(packed.count * packed.byteStride)
    MeshoptDecoder.decodeGltfBuffer(plain, packed.count, packed.byteStride, bin.subarray(from, from + packed.byteLength), packed.mode, packed.filter)
    return Array.from(new Kind(plain.buffer, 0, a.count * size))
  }
  const [position, normal, uv, joints, weights] = PARTS.map(([part]) => read(prim.attributes[/** @type {string} */ (NAMES[part])]))
  return /** @type {Skin} */ ({ position, normal, uv, joints, weights, index: read(prim.indices) })
}

/**
 * The bones a character's corners are held by, in the order their numbers mean.
 * @param {Uint8Array} bytes
 * @returns {string[]}
 */
export function boneNames(bytes) {
  const { json } = openSkin(bytes)
  return json.skins[0].joints.map((/** @type {number} */ i) => json.nodes[i].name)
}

/**
 * The same file with another mesh.
 * @param {Uint8Array} bytes
 * @param {Skin} skin
 */
export function writeSkin(bytes, skin) {
  const { json, bin, prim } = openSkin(bytes)
  const mesh = arrange(skin)
  const count = mesh.position.length / 3
  /** The packed data of the views that change. @type {Map<number, { data: Uint8Array, count: number, stride: number, filter?: string }>} */
  const fresh = new Map()
  for (const [part, size] of PARTS) {
    const a = json.accessors[prim.attributes[/** @type {string} */ (NAMES[part])]]
    const Kind = /** @type {Float32ArrayConstructor} */ (KINDS[a.componentType])
    const plain = Kind.from(mesh[part])
    const stride = size * Kind.BYTES_PER_ELEMENT
    fresh.set(a.bufferView, { ...(size === 3 ? packExp(plain, count) : { data: pack(plain, count, stride, 'ATTRIBUTES') }), count, stride })
    a.count = count
    if (part === 'position')
      for (const [key, pick] of /** @type {const} */ ([
        ['min', Math.min],
        ['max', Math.max],
      ]))
        a[key] = [0, 1, 2].map((k) => plain.reduce((m, v, i) => (i % 3 === k ? pick(m, v) : m), key === 'min' ? Infinity : -Infinity))
  }
  const triangles = json.accessors[prim.indices]
  const wide = count > 65535
  triangles.componentType = wide ? 5125 : 5123
  triangles.count = mesh.index.length
  const stride = wide ? 4 : 2
  const index = (wide ? Uint32Array : Uint16Array).from(mesh.index)
  fresh.set(triangles.bufferView, { data: pack(index, index.length, stride, 'TRIANGLES'), count: index.length, stride })

  const held = heldBy(json, bin)
  for (const [i, { data, count, stride, filter }] of fresh) {
    const { view } = /** @type {Held} */ (held[i])
    view.byteLength = count * stride
    const { filter: _, ...packed } = view.extensions[EXT]
    view.extensions[EXT] = { ...packed, count, byteStride: stride, ...(filter ? { filter } : {}) }
    held[i] = { view, data }
  }
  return assemble(json, held)
}

/** @param {any} json @param {Buffer} bin @returns {Held[]} */
export const heldBy = (json, bin) =>
  json.bufferViews.map((/** @type {any} */ view) => {
    const { byteOffset = 0, byteLength } = view.extensions?.[EXT] ?? view
    return { view, data: bin.subarray(byteOffset, byteOffset + byteLength) }
  })

/**
 * The file with these views, laid one after another; a second buffer only says how big the packed ones are unpacked.
 * @param {any} json
 * @param {Held[]} held
 */
export function assemble(json, held) {
  /** @type {Uint8Array[]} */
  const chunks = []
  let size = 0
  let unpacked = 0
  for (const { view, data } of held) {
    const packed = view.extensions?.[EXT]
    Object.assign(packed ?? view, { byteOffset: size, byteLength: data.length })
    if (packed) {
      view.byteOffset = unpacked
      unpacked += Math.ceil(view.byteLength / 4) * 4
    }
    const pad = -data.length & 3
    chunks.push(data, new Uint8Array(pad))
    size += data.length + pad
  }
  json.bufferViews = held.map((h) => h.view)
  json.buffers = [{ byteLength: size }, ...(unpacked ? [{ byteLength: unpacked, extensions: { [EXT]: { fallback: true } } }] : [])]
  return joinGlb(json, chunks)
}

/**
 * A binary glTF put together.
 * @param {object} json
 * @param {Uint8Array[]} chunks its data, already padded to four bytes
 */
export function joinGlb(json, chunks) {
  const size = chunks.reduce((sum, c) => sum + c.length, 0)
  let text = Buffer.from(JSON.stringify(json))
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)])
  const head = Buffer.alloc(20)
  head.write('glTF', 0, 'latin1')
  head.writeUInt32LE(2, 4)
  head.writeUInt32LE(28 + text.length + size, 8)
  head.writeUInt32LE(text.length, 12)
  head.write('JSON', 16, 'latin1')
  const mid = Buffer.alloc(8)
  mid.writeUInt32LE(size, 0)
  mid.write('BIN\0', 4, 'latin1')
  return Buffer.concat([head, text, mid, ...chunks])
}

/**
 * Corners and triangles in the order that packs best, without corners nothing uses.
 * @param {Skin} skin
 * @returns {Skin}
 */
function arrange(skin) {
  const index = Uint32Array.from(skin.index)
  const [remap, used] = MeshoptEncoder.reorderMesh(index, true, true)
  /** @type {Skin} */
  const out = { position: [], normal: [], uv: [], joints: [], weights: [], index: Array.from(index) }
  for (const [part, size] of PARTS) {
    const list = Array.from({ length: used * size }, () => 0)
    remap.forEach((to, from) => {
      if (to < used) for (let k = 0; k < size; k++) list[to * size + k] = /** @type {number} */ (skin[part][from * size + k])
    })
    out[part] = list
  }
  return out
}

/** @param {ArrayBufferView} plain @param {number} count @param {number} stride @param {string} mode */
export const pack = (plain, count, stride, mode) =>
  MeshoptEncoder.encodeGltfBuffer(new Uint8Array(plain.buffer, plain.byteOffset, plain.byteLength), count, stride, mode)

/**
 * Places and normals packed tighter, as they are in the file already: rounded the least that keeps every number.
 * @param {Float32Array} plain
 * @param {number} count
 */
function packExp(plain, count) {
  let best = { data: pack(plain, count, 12, 'ATTRIBUTES'), filter: /** @type {string | undefined} */ (undefined) }
  for (const mode of /** @type {const} */ (['SharedVector', 'SharedComponent', 'Separate']))
    for (let bits = 10; bits <= 24; bits++) {
      const rounded = MeshoptEncoder.encodeFilterExp(plain, count, 12, bits, mode)
      const data = pack(rounded, count, 12, 'ATTRIBUTES')
      const back = new Uint8Array(count * 12)
      MeshoptDecoder.decodeGltfBuffer(back, count, 12, data, 'ATTRIBUTES', 'EXPONENTIAL')
      const got = new Float32Array(back.buffer)
      if (!plain.every((v, i) => v === got[i])) continue
      if (data.length < best.data.length) best = { data, filter: 'EXPONENTIAL' }
      break
    }
  return best
}
