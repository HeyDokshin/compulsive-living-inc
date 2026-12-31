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
import { open, packedPicture, packWebp, unpack, withPictures } from './pictures.mjs'
import { readSkin } from './skin_glb.mjs'
import { fillGaps, layFlat, lift, paintOver, placesOf, repaint, unmix } from './texels.mjs'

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
      const packed = packedPicture({ json, bin }, image)
      const picture = await unpack(page, packed)
      const { size } = picture
      const places = placesOf(skin, size)
      paintOver(picture, places, marks, image === relief ? [128, 128, 255] : null)
      if (image === relief) layFlat(picture)
      else {
        for (const change of changes) repaint(picture, places, change)
        for (const mix of mixes) unmix(picture, places, mix)
        if (floor > 0) lift(picture, places, floor, keep)
      }
      fillGaps(picture, (i) => !Number.isNaN(places[i * 3]))
      done.set(image, await packWebp(page, picture, image === relief ? RELIEF_QUALITY : COLOR_QUALITY))
      console.log(path, image === relief ? 'relief' : 'color', size, packed.data.length, '->', done.get(image).length)
    }
    writeFileSync(path, withPictures(file, done))
  }
  await browser.close()
}
const COLOR_QUALITY = 0.95
const RELIEF_QUALITY = 0.93

await main()
