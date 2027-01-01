/** Characters' files taken apart for Blender and packed again (tools/models/fit_character.mjs). */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { packSkin, unpackGlb } from '../../tools/models/pack_glb.mjs'
import { boneNames, readSkin, writeSkin } from '../../tools/models/skin_glb.mjs'
import { repoPath } from '../helpers/content'

const file = readFileSync(repoPath('content/villagers/models/bublik.glb'))
const boy = readFileSync(repoPath('content/player/models/boy.glb'))

const jsonOf = (b: Buffer) => JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12)))
const binOf = (b: Buffer) => b.subarray(28 + b.readUInt32LE(12))
/** What a view holds, as it lies in the file. */
const held = (b: Buffer, view: number) => {
  const { byteOffset = 0, byteLength } = jsonOf(b).bufferViews[view]
  return binOf(b).subarray(byteOffset, byteOffset + byteLength)
}
const pictures = (b: Buffer) => jsonOf(b).images.map((i: { bufferView: number }) => held(b, i.bufferView).toString('base64'))

/** A plain file whose places and normals lie in one view, a place and its normal side by side. */
function interleaved(plain: Buffer): Buffer {
  const json = jsonOf(plain)
  const { POSITION, NORMAL } = json.meshes[0].primitives[0].attributes
  const [place, normal] = [POSITION, NORMAL].map((i: number) => held(plain, json.accessors[i].bufferView))
  const both = Buffer.concat(Array.from({ length: place!.length / 12 }, (_, i) => [place!, normal!].map((d) => d.subarray(i * 12, i * 12 + 12))).flat())
  const bin = binOf(plain)
  json.bufferViews.push({ buffer: 0, byteOffset: bin.length, byteLength: both.length, byteStride: 24 })
  Object.assign(json.accessors[POSITION], { bufferView: json.bufferViews.length - 1, byteOffset: 0 })
  Object.assign(json.accessors[NORMAL], { bufferView: json.bufferViews.length - 1, byteOffset: 12 })
  json.buffers[0].byteLength = bin.length + both.length
  return fileOf(plain, json, Buffer.concat([bin, both]))
}

/** The file with this in it instead. */
function fileOf(plain: Buffer, json: { buffers: { byteLength: number }[] }, bin: Buffer): Buffer {
  const text = Buffer.from(JSON.stringify(json))
  const head = Buffer.concat([text, Buffer.alloc(-text.length & 3, ' ')])
  const [start, chunk] = [Buffer.from(plain.subarray(0, 20)), Buffer.from(plain.subarray(20 + plain.readUInt32LE(12), 28 + plain.readUInt32LE(12)))]
  start.writeUInt32LE(28 + head.length + bin.length, 8)
  start.writeUInt32LE(head.length, 12)
  chunk.writeUInt32LE(bin.length, 0)
  return Buffer.concat([start, head, chunk, bin])
}

describe("characters' files for Blender and back", () => {
  it('unpacks a character and packs it so that the tools read the same mesh', () => {
    const plain = unpackGlb(file)
    expect(jsonOf(plain).extensionsUsed).not.toContain('EXT_meshopt_compression')
    expect(jsonOf(plain).extensionsRequired).not.toContain('EXT_meshopt_compression')
    const [was, now] = [readSkin(file), readSkin(packSkin(plain))]
    expect(now.index.length).toBe(was.index.length)
    expect(now.position.every((v, i) => Math.abs(v - was.position[i]!) < 1e-3)).toBe(true)
    for (const part of ['normal', 'uv', 'joints', 'weights'] as const) expect(now[part]).toEqual(was[part])
    expect(boneNames(packSkin(plain))).toEqual(boneNames(file))
  })

  it('unpacks the clips too', () => {
    const plain = unpackGlb(boy)
    const { animations, accessors, bufferViews, buffers } = jsonOf(plain)
    expect(animations).toHaveLength(10)
    expect(buffers).toEqual([{ byteLength: binOf(plain).length }])
    expect(bufferViews.filter((v: { buffer: number; extensions?: object }) => v.buffer || v.extensions)).toEqual([])
    // the moments of a clip go up from its start to its end
    const times = accessors[animations[0].samplers[0].input]
    const bytes = held(plain, times.bufferView)
    const at = Array.from({ length: times.count }, (_, i) => bytes.readFloatLE(i * 4))
    expect(at).toEqual([...at].sort((a, b) => a - b))
    expect([at[0], at.at(-1)]).toEqual([times.min[0], times.max[0]])
  })

  it('leaves the pictures and the skeleton as they are, and the tools can write into what it packed', () => {
    const packed = packSkin(unpackGlb(file))
    expect(pictures(packed)).toEqual(pictures(file))
    expect(jsonOf(packed).nodes).toEqual(jsonOf(file).nodes)
    const skin = readSkin(packed)
    expect(readSkin(writeSkin(packed, skin)).index).toHaveLength(skin.index.length)
    expect(packed.length).toBeLessThan(unpackGlb(file).length * 0.75)
  })

  it('will not pack what is packed already, nor a mesh with something the tools do not know', () => {
    expect(() => packSkin(file)).toThrow(/a plain mesh/)
    const plain = unpackGlb(file)
    const json = jsonOf(plain)
    const { attributes } = json.meshes[0].primitives[0]
    attributes.COLOR_0 = attributes.NORMAL
    expect(() => packSkin(fileOf(plain, json, binOf(plain)))).toThrow(/a mesh with .*COLOR_0/)
  })

  it('gives each attribute a view of its own when the file has them side by side', () => {
    expect(readSkin(packSkin(interleaved(unpackGlb(file))))).toEqual(readSkin(packSkin(unpackGlb(file))))
  })
})
