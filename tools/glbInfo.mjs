#!/usr/bin/env node
/**
 * What a model file costs once loaded (docs/20-visual-rules.md):
 *
 *   node tools/glbInfo.mjs file.glb [more.glb ...]
 *
 * The size of the file says little about graphics memory: a picture is packed in the file and lies there
 * unpacked, four bytes a pixel and a third more for its mipmaps.
 */
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

/** @type {Record<number, number>} */
const COMPONENT = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }
/** @type {Record<string, number>} */
const PARTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 }
const TRIANGLES = 4

/**
 * Width and height from the header of a PNG, JPEG or WebP.
 * @param {Buffer} b
 */
function pictureSize(b) {
  if (b.readUInt32BE(0) === 0x89504e47) return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) }
  if (b.readUInt16BE(0) === 0xffd8) {
    let at = 2
    while (at + 9 < b.length) {
      const marker = b[at + 1] ?? 0
      // start-of-frame markers, without the tables that share their range (DHT, JPG, DAC)
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { width: b.readUInt16BE(at + 7), height: b.readUInt16BE(at + 5) }
      }
      at += 2 + b.readUInt16BE(at + 2)
    }
  }
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
    const kind = b.toString('latin1', 12, 16)
    if (kind === 'VP8X') return { width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 }
    if (kind === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff }
    if (kind === 'VP8L') {
      const bits = b.readUInt32LE(21)
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }
    }
  }
  throw new Error('glbInfo: a picture that is neither PNG, JPEG nor WebP')
}

/**
 * @param {Uint8Array} bytes
 * @returns {{ triangles: number, textures: Array<{ width: number, height: number, bytes: number }>, gpuBytes: number }}
 */
export function glbInfo(bytes) {
  const file = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (file.toString('latin1', 0, 4) !== 'glTF') throw new Error('glbInfo: not a GLB file')
  const jsonLength = file.readUInt32LE(12)
  const gltf = JSON.parse(file.toString('utf8', 20, 20 + jsonLength))
  const bin = file.subarray(28 + jsonLength)

  let triangles = 0
  const used = new Set()
  for (const mesh of gltf.meshes ?? []) {
    for (const p of mesh.primitives) {
      for (const i of Object.values(p.attributes)) used.add(i)
      if (p.indices !== undefined) used.add(p.indices)
      if ((p.mode ?? TRIANGLES) === TRIANGLES) triangles += gltf.accessors[p.indices ?? p.attributes.POSITION].count / 3
    }
  }
  let gpuBytes = 0
  for (const i of used) {
    const a = gltf.accessors[i]
    gpuBytes += a.count * (PARTS[a.type] ?? 1) * (COMPONENT[a.componentType] ?? 4)
  }

  const textures = (gltf.images ?? []).map((/** @type {{ bufferView: number }} */ image) => {
    const v = gltf.bufferViews[image.bufferView]
    const { width, height } = pictureSize(bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength))
    return { width, height, bytes: Math.round((width * height * 4 * 4) / 3) }
  })
  for (const t of textures) gpuBytes += t.bytes
  return { triangles, textures, gpuBytes }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const path of process.argv.slice(2)) {
    const bytes = readFileSync(path)
    const { triangles, textures, gpuBytes } = glbInfo(bytes)
    const pictures = textures.map((t) => `${t.width}x${t.height}`).join(' ')
    console.log(`${path}\t${bytes.length} B\t${triangles} tris\t${(gpuBytes / 1048576).toFixed(2)} MB GPU\t${pictures}`)
  }
}
