// A character's file made plain for a Blender that cannot read packed meshes, and packed again as the game and the
// other tools want it (fit_character.mjs does both: Blender's own Python package has no meshopt library).
import { MeshoptDecoder } from 'meshoptimizer'
import { PARTS } from './seams.mjs'
import { EXT, joinGlb, KINDS, NAMES, openGlb, openSkin, pack, SIZES } from './skin_glb.mjs'

/** A view of the file and what it holds; `view.extensions` says that the data is packed. @typedef {{ view: any, data: Uint8Array }} Held */

/**
 * The same file with nothing packed in it: mesh, clips and pictures as they were.
 * @param {Uint8Array} bytes
 */
export function unpackGlb(bytes) {
  const { json, bin } = openGlb(bytes)
  const held = heldBy(json, bin).map(({ view, data }) => {
    const { [EXT]: packed, ...others } = view.extensions ?? {}
    if (!packed) return { view, data }
    const plain = new Uint8Array(packed.count * packed.byteStride)
    MeshoptDecoder.decodeGltfBuffer(plain, packed.count, packed.byteStride, data, packed.mode, packed.filter)
    const { extensions: _, ...own } = view
    return { view: { ...own, buffer: 0, ...(Object.keys(others).length ? { extensions: others } : {}) }, data: plain }
  })
  for (const list of /** @type {const} */ (['extensionsUsed', 'extensionsRequired'])) {
    const left = json[list]?.filter((/** @type {string} */ name) => name !== EXT)
    if (left?.length) json[list] = left
    else delete json[list]
  }
  return assemble(json, held)
}

/**
 * A plain character's file with its mesh packed the way `readSkin` reads it: every attribute in a view of its own,
 * number for number and corner for corner. Clips, skeleton and pictures are left as they are.
 * @param {Uint8Array} bytes
 */
export function packSkin(bytes) {
  const { json, bin, prim } = openSkin(bytes)
  // the tools change these five together; another one would keep the corners it had
  if (Object.keys(prim.attributes).length !== PARTS.length) throw new Error(`pack_glb: a mesh with ${Object.keys(prim.attributes)}`)
  const held = heldBy(json, bin)
  /** @param {number} i @param {string} mode @param {number} target */
  const own = (i, mode, target) => {
    const a = json.accessors[i]
    const { view, data } = /** @type {Held} */ (held[a.bufferView])
    const Kind = KINDS[a.componentType]
    const size = SIZES[a.type]
    if (!Kind || !size || a.normalized || a.sparse || view.extensions) throw new Error('pack_glb: a plain mesh of whole numbers and floats expected')
    const stride = size * Kind.BYTES_PER_ELEMENT
    const step = view.byteStride ?? stride
    const plain = new Uint8Array(a.count * stride)
    for (let k = 0; k < a.count; k++) {
      const from = (a.byteOffset ?? 0) + k * step
      plain.set(data.subarray(from, from + stride), k * stride)
    }
    const packed = pack(plain, a.count, stride, mode)
    a.bufferView = held.length
    delete a.byteOffset
    held.push({
      view: { buffer: 1, byteLength: plain.length, target, extensions: { [EXT]: { buffer: 0, byteStride: stride, count: a.count, mode } } },
      data: packed,
    })
  }
  for (const [part] of PARTS) own(prim.attributes[/** @type {string} */ (NAMES[part])], 'ATTRIBUTES', ARRAY)
  own(prim.indices, 'TRIANGLES', ELEMENTS)
  for (const list of /** @type {const} */ (['extensionsUsed', 'extensionsRequired'])) json[list] = [...(json[list] ?? []), EXT]

  // the views the mesh lay in go, unless something else lies there too
  const users = [...json.accessors, ...(json.images ?? [])].filter((u) => u.bufferView !== undefined)
  const wanted = [...new Set(users.map((u) => u.bufferView))].sort((a, b) => a - b)
  for (const u of users) u.bufferView = wanted.indexOf(u.bufferView)
  return assemble(
    json,
    wanted.map((i) => /** @type {Held} */ (held[i])),
  )
}

const ARRAY = 34962
const ELEMENTS = 34963

/** @param {any} json @param {Buffer} bin @returns {Held[]} */
const heldBy = (json, bin) =>
  json.bufferViews.map((/** @type {any} */ view) => {
    const { byteOffset = 0, byteLength } = view.extensions?.[EXT] ?? view
    return { view, data: bin.subarray(byteOffset, byteOffset + byteLength) }
  })

/**
 * The file with these views, laid one after another; a second buffer only says how big the packed ones are unpacked.
 * @param {any} json
 * @param {Held[]} held
 */
function assemble(json, held) {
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
