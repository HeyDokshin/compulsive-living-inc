// The pictures in a character's file: found, unpacked, packed again and put back (skin_pictures.mjs, relief.mjs).
// Chrome does the unpacking and packing: there is no library for WebP here.

/** @typedef {import('./texels.mjs').Picture} Picture */

/** @param {Buffer} file */
export function open(file) {
  const length = file.readUInt32LE(12)
  const json = JSON.parse(file.toString('utf8', 20, 20 + length))
  /** @param {{ index: number }} t */
  const image = (t) => json.textures[t.index].extensions?.EXT_texture_webp?.source ?? json.textures[t.index].source
  const [material] = json.materials
  return { json, bin: file.subarray(28 + length), color: image(material.pbrMetallicRoughness.baseColorTexture), relief: image(material.normalTexture) }
}

/** A picture as it lies in the file. @param {{ json: any, bin: Buffer }} file @param {number} image */
export function packedPicture({ json, bin }, image) {
  const { mimeType, bufferView } = json.images[image]
  const { byteOffset = 0, byteLength } = json.bufferViews[bufferView]
  return { mime: mimeType, data: bin.subarray(byteOffset, byteOffset + byteLength) }
}

/** The same file with other pictures (by image). @param {Buffer} file @param {Map<number, Buffer>} pictures */
export function withPictures(file, pictures) {
  const { json, bin } = open(file)
  const views = new Map([...pictures].map(([image, data]) => [json.images[image].bufferView, data]))
  /** @type {Buffer[]} */
  const parts = []
  let size = 0
  json.bufferViews.forEach((/** @type {any} */ view, /** @type {number} */ i) => {
    const at = view.extensions?.EXT_meshopt_compression ?? view
    const from = at.byteOffset ?? 0
    const data = views.get(i) ?? bin.subarray(from, from + at.byteLength)
    const pad = Buffer.alloc((4 - (data.length % 4)) % 4)
    at.byteOffset = size
    at.byteLength = data.length
    parts.push(data, pad)
    size += data.length + pad.length
  })
  json.buffers[0].byteLength = size
  const text = Buffer.from(JSON.stringify(json))
  const head = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, ' ')])
  const out = Buffer.alloc(28)
  out.write('glTF', 0)
  out.writeUInt32LE(2, 4)
  out.writeUInt32LE(28 + head.length + size, 8)
  out.writeUInt32LE(head.length, 12)
  out.write('JSON', 16)
  const chunk = Buffer.alloc(8)
  chunk.writeUInt32LE(size, 0)
  chunk.write('BIN\0', 4)
  return Buffer.concat([out.subarray(0, 20), head, chunk, ...parts])
}

/**
 * A square picture's texels, byte for byte.
 * @param {import('@playwright/test').Page} page
 * @param {{ mime: string, data: Buffer }} packed
 * @returns {Promise<Picture>}
 */
export async function unpack(page, { mime, data }) {
  const got = await page.evaluate(
    async (/** @type {string} */ url) => {
      const picture = await createImageBitmap(await (await fetch(url)).blob(), { colorSpaceConversion: 'none' })
      const canvas = Object.assign(document.createElement('canvas'), { width: picture.width, height: picture.height })
      const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'))
      g.drawImage(picture, 0, 0)
      const px = g.getImageData(0, 0, picture.width, picture.height).data
      let out = ''
      for (let i = 0; i < px.length; i += 32768) out += String.fromCharCode(...px.subarray(i, i + 32768))
      return { size: picture.width, text: btoa(out) }
    },
    `data:${mime};base64,${data.toString('base64')}`,
  )
  return { size: got.size, data: new Uint8ClampedArray(Buffer.from(got.text, 'base64')) }
}

/** @param {import('@playwright/test').Page} page @param {Picture} picture @param {number} quality 0…1 @returns {Promise<Buffer>} */
export async function packWebp(page, { size, data }, quality) {
  const webp = await page.evaluate(
    async ({ data, size, quality }) => {
      const px = Uint8ClampedArray.from(atob(data), (c) => c.charCodeAt(0))
      const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size })
      ;/** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')).putImageData(new ImageData(px, size, size), 0, 0)
      return canvas.toDataURL('image/webp', quality).split(',')[1]
    },
    { data: Buffer.from(data).toString('base64'), size, quality },
  )
  return Buffer.from(/** @type {string} */ (webp), 'base64')
}
