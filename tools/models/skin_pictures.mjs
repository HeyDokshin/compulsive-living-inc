// The pictures of characters' files (color and relief) made whole, in place:
// node tools/models/skin_pictures.mjs [--spot=x,y,z,rx,ry,rz …] [--unmix=#first,#second,x,y,z,rx,ry,rz …]
//   [--repaint=#paint,#other,x,y,z,rx,ry,rz …] [--lift=0.03 [--keep=x,y,rx,ry …]] [--by=full.glb] file.glb[,x,y,rx,ry[,x,y,rx,ry…]] …
// - the ground between the pieces of a picture was black: from afar (mipmaps) and at every seam it bled into the
//   character as dark specks and lines. It takes the colors of the pieces next to it instead;
// - slopes that face into the body (left by whatever baked them) are laid flat: they shone as slivers;
// - what is painted inside an ellipse on the front (the file's units) is painted over with what lies around it, and
//   its relief laid flat: eyes the game draws itself (`skinned.eyes`);
// - the same anywhere on the body, inside an ellipsoid (`--spot`, for all the files named): a painted highlight, a stray mark;
// - where two paints ran into each other, such an ellipsoid with their colours (`--unmix`) tells them apart: a smear goes
//   to the first;
// - `--repaint` turns one paint into another inside such an ellipsoid, its shading and the paints of another hue stay: a
//   shirt's colour that ran onto the trousers;
// - with `--lift`, what is nearly black becomes at least so bright (linear), but for what is inside a `--keep` on the
//   front (a nose): the game's light shapes it then.
// - `--by=full.glb`: where a spot of the picture lies is read from this file (the full one a light copy was thinned from, of
//   the same picture): a thinned mesh may have triangles stretched across others in the picture, and they hide the face.
// The pictures are packed again by Chrome (WebP), the rest of the file is carried over byte for byte.
import { readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { readSkin } from './skin_glb.mjs'
import { fillGaps, layFlat, lift, paintOver, placesOf, repaint, unmix } from './texels.mjs'

/** @param {Buffer} file */
function open(file) {
  const length = file.readUInt32LE(12)
  const json = JSON.parse(file.toString('utf8', 20, 20 + length))
  /** @param {{ index: number }} t */
  const image = (t) => json.textures[t.index].extensions?.EXT_texture_webp?.source ?? json.textures[t.index].source
  const [material] = json.materials
  return { json, bin: file.subarray(28 + length), color: image(material.pbrMetallicRoughness.baseColorTexture), relief: image(material.normalTexture) }
}

/** The same file with other pictures (by image). @param {Buffer} file @param {Map<number, Buffer>} pictures */
function withPictures(file, pictures) {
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

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    spot: { type: 'string', multiple: true, default: [] },
    unmix: { type: 'string', multiple: true, default: [] },
    repaint: { type: 'string', multiple: true, default: [] },
    lift: { type: 'string', default: '0' },
    keep: { type: 'string', multiple: true, default: [] },
    by: { type: 'string' },
  },
})
/** Numbers of an option, as many as it needs. @param {string} name @param {string} text @param {number} count */
function numbersOf(name, text, count) {
  const numbers = text.split(',').map(Number)
  if (numbers.length !== count || !numbers.every(Number.isFinite)) throw new Error(`skin_pictures: --${name} takes ${count} number(s), got "${text}"`)
  return numbers
}
const spots = values.spot.map((s) => {
  const [x, y, z, rx, ry, rz] = numbersOf('spot', s, 6)
  return { x, y, z, rx, ry, rz }
})
/** Two colours and the place where they are. @param {'unmix' | 'repaint'} name @param {string} s */
function paintsOf(name, s) {
  const [, first, second, place] = /^#([0-9a-f]{6}),#([0-9a-f]{6}),(.+)$/i.exec(s) ?? []
  if (!first || !second || !place) throw new Error(`skin_pictures: --${name} takes two colours and a place, got "${s}"`)
  const [x, y, z, rx, ry, rz] = numbersOf(name, place, 6)
  return { first: [...Buffer.from(first, 'hex')], second: [...Buffer.from(second, 'hex')], x, y, z, rx, ry, rz }
}
const mixes = values.unmix.map((s) => paintsOf('unmix', s))
const changes = values.repaint.map((s) => paintsOf('repaint', s))
const keep = values.keep.map((s) => {
  const [x, y, rx, ry] = numbersOf('keep', s, 4)
  return { x, y, rx, ry }
})
const [floor] = numbersOf('lift', values.lift, 1)

async function main() {
  const { chromium } = await import('@playwright/test')
  const browser = await chromium.launch({ channel: 'chrome' })
  const page = await browser.newPage()
  for (const arg of positionals) {
    const [path, ...numbers] = arg.split(',')
    const file = readFileSync(path)
    const { json, bin, color, relief } = open(file)
    const skin = readSkin(values.by ? readFileSync(values.by) : file)
    /** @type {import('./texels.mjs').Mark[]} */
    const marks = [...spots]
    for (let i = 0; i + 3 < numbers.length; i += 4) {
      const [x, y, rx, ry] = numbers.slice(i, i + 4).map(Number)
      marks.push({ x, y, rx, ry })
    }
    const done = new Map()
    for (const image of [color, relief]) {
      const view = json.bufferViews[json.images[image].bufferView]
      const packed = bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength)
      const { size, text } = await page.evaluate(
        async (/** @type {string} */ data) => {
          const picture = await createImageBitmap(await (await fetch(data)).blob(), { colorSpaceConversion: 'none' })
          const canvas = Object.assign(document.createElement('canvas'), { width: picture.width, height: picture.height })
          const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'))
          g.drawImage(picture, 0, 0)
          const px = g.getImageData(0, 0, picture.width, picture.height).data
          let out = ''
          for (let i = 0; i < px.length; i += 32768) out += String.fromCharCode(...px.subarray(i, i + 32768))
          return { size: picture.width, text: btoa(out) }
        },
        `data:image/webp;base64,${packed.toString('base64')}`,
      )
      const picture = { size, data: new Uint8ClampedArray(Buffer.from(text, 'base64')) }
      const places = placesOf(skin, size)
      paintOver(picture, places, marks, image === relief ? [128, 128, 255] : null)
      if (image === relief) layFlat(picture)
      else {
        for (const change of changes) repaint(picture, places, change)
        for (const mix of mixes) unmix(picture, places, mix)
        if (floor > 0) lift(picture, places, floor, keep)
      }
      fillGaps(picture, (i) => !Number.isNaN(places[i * 3]))
      const webp = await page.evaluate(
        async ({ data, size, quality }) => {
          const px = Uint8ClampedArray.from(atob(data), (c) => c.charCodeAt(0))
          const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size })
          ;/** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')).putImageData(new ImageData(px, size, size), 0, 0)
          return canvas.toDataURL('image/webp', quality).split(',')[1]
        },
        { data: Buffer.from(picture.data).toString('base64'), size, quality: image === relief ? RELIEF_QUALITY : COLOR_QUALITY },
      )
      done.set(image, Buffer.from(/** @type {string} */ (webp), 'base64'))
      console.log(path, image === relief ? 'relief' : 'color', size, packed.length, '->', done.get(image).length)
    }
    writeFileSync(path, withPictures(file, done))
  }
  await browser.close()
}
const COLOR_QUALITY = 0.95
const RELIEF_QUALITY = 0.93

await main()
