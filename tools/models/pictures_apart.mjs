// The pictures of a pack taken out of its file, in two sizes, so that the game unpacks only the one it draws:
// node tools/models/pictures_apart.mjs content/nature/models/trees.glb
//   trees.glb        the shapes, with a material that names no picture
//   trees_fine.glb   the pictures as they were, byte for byte, and no shapes
//   trees_small.glb  the same, half as wide (packed again by Chrome, WebP)
// The pack's model says so: `pictures: { fine: 'nature:trees_fine', small: 'nature:trees_small' }`.
import { readFileSync, writeFileSync } from 'node:fs'

const QUALITY = 0.92

/** @param {any} json @param {Buffer[]} chunks one per buffer view */
function pack(json, chunks) {
  /** @type {Buffer[]} */
  const parts = []
  let size = 0
  chunks.forEach((data, i) => {
    const at = json.bufferViews[i].extensions?.EXT_meshopt_compression ?? json.bufferViews[i]
    const pad = Buffer.alloc((4 - (data.length % 4)) % 4)
    Object.assign(at, { byteOffset: size, byteLength: data.length })
    parts.push(data, pad)
    size += data.length + pad.length
  })
  json.buffers[0].byteLength = size
  const text = Buffer.from(JSON.stringify(json))
  const head = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, ' ')])
  const [start, body] = [Buffer.alloc(20), Buffer.alloc(8)]
  start.write('glTF', 0)
  start.writeUInt32LE(2, 4)
  start.writeUInt32LE(28 + head.length + size, 8)
  start.writeUInt32LE(head.length, 12)
  start.write('JSON', 16)
  body.writeUInt32LE(size, 0)
  body.write('BIN\0', 4)
  return Buffer.concat([start, head, body, ...parts])
}

const path = process.argv[2]
if (!path?.endsWith('.glb')) throw new Error('usage: node tools/models/pictures_apart.mjs pack.glb')
const file = readFileSync(path)
const length = file.readUInt32LE(12)
const json = JSON.parse(file.toString('utf8', 20, 20 + length))
if (!json.images?.length) throw new Error(`${path} has no pictures (taken out already?)`)
const bin = file.subarray(28 + length)
const bytes = json.bufferViews.map((/** @type {any} */ view) => {
  const at = view.extensions?.EXT_meshopt_compression ?? view
  return bin.subarray(at.byteOffset ?? 0, (at.byteOffset ?? 0) + at.byteLength)
})
const pictures = json.images.map((/** @type {any} */ image) => bytes[image.bufferView])

const { chromium } = await import('@playwright/test')
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage()
const small = []
for (const picture of pictures) {
  const [half, side] = await page.evaluate(
    async ({ data, quality }) => {
      const whole = await createImageBitmap(await (await fetch(data)).blob(), { colorSpaceConversion: 'none' })
      const canvas = Object.assign(document.createElement('canvas'), { width: whole.width / 2, height: whole.height / 2 })
      const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'))
      g.imageSmoothingQuality = 'high'
      g.drawImage(whole, 0, 0, canvas.width, canvas.height)
      return [/** @type {string} */ (canvas.toDataURL('image/webp', quality).split(',')[1]), canvas.width]
    },
    { data: `data:image/webp;base64,${picture.toString('base64')}`, quality: QUALITY },
  )
  small.push(Buffer.from(String(half), 'base64'))
  console.log(`${side} px: ${picture.length} -> ${small.at(-1)?.length}`)
}
await browser.close()

/** @param {Buffer[]} of */
const only = (of) =>
  pack(
    {
      asset: json.asset,
      extensionsUsed: ['EXT_texture_webp'],
      extensionsRequired: ['EXT_texture_webp'],
      buffers: [{}],
      bufferViews: of.map(() => ({ buffer: 0 })),
      images: json.images.map((/** @type {any} */ image, /** @type {number} */ i) => ({ ...image, bufferView: i })),
      samplers: json.samplers,
      textures: json.textures,
      materials: json.materials,
    },
    [...of],
  )
writeFileSync(path.replace(/\.glb$/, '_fine.glb'), only(pictures))
writeFileSync(path.replace(/\.glb$/, '_small.glb'), only(small))

// the shapes: the views of the pictures go, and those behind them move up
const gone = new Set(json.images.map((/** @type {any} */ image) => image.bufferView))
const to = json.bufferViews.map((/** @type {unknown} */ _, /** @type {number} */ i) => i - [...gone].filter((g) => g < i).length)
for (const accessor of json.accessors) if (accessor.bufferView !== undefined) accessor.bufferView = to[accessor.bufferView]
json.bufferViews = json.bufferViews.filter((/** @type {unknown} */ _, /** @type {number} */ i) => !gone.has(i))
for (const material of json.materials) {
  delete material.normalTexture
  delete material.pbrMetallicRoughness.baseColorTexture
  delete material.pbrMetallicRoughness.metallicRoughnessTexture
}
for (const list of ['images', 'textures', 'samplers']) delete json[list]
for (const list of ['extensionsUsed', 'extensionsRequired']) json[list] = json[list]?.filter((/** @type {string} */ e) => e !== 'EXT_texture_webp')
writeFileSync(
  path,
  pack(
    json,
    bytes.filter((/** @type {unknown} */ _, /** @type {number} */ i) => !gone.has(i)),
  ),
)
