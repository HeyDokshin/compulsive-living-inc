/**
 * Under an eye the game draws the picture is bare (GitHub only, `npm run e2e:ci`: unpacking the pictures takes a browser),
 * in the full files and in the light ones: what is left of a painted eye shows beside the drawn one when it looks aside.
 * Dark remains: node tools/models/skin_pictures.mjs --by=<full file> <file>,x,y,rx,ry.
 */
import { existsSync, readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { readSkin } from '../../tools/models/skin_glb.mjs'
import { placesOf } from '../../tools/models/texels.mjs'
import { modelsOf, PACKS } from '../helpers/models'

/** A texel this much darker than the skin round the eye (their brightness, 0…1) is paint. */
const DARK = 0.6
/** The skin that says how dark it is there, in sizes of the eye (its darker part: an eye may lie on the edge of a dark stripe). */
const ROUND = [1.15, 1.6] as const
/** What lies further behind the skin (the file's units) is the inside of the head. */
const DEEP = 0.03
/** Most of an eye that may be dark: the shade of a seam or of a frame. */
const LEFT = 0.01
/** Fewer texels than this in an eye or round it say nothing: it is looked for in the wrong place. */
const ENOUGH = 40
/** So many characters there are at least, each with a light copy. */
const CAST = 29

const files = PACKS.flatMap((pack) =>
  modelsOf(pack).flatMap(({ id, skinned }) =>
    skinned?.eyes?.drawn ? ['', '_light'].map((light) => ({ file: `content/${pack}/models/${id.split(':')[1]}${light}.glb`, eyes: skinned.eyes! })) : [],
  ),
)

/** The colour picture of a character's file, four bytes a texel. */
async function pictureOf(page: Page, file: Buffer): Promise<{ size: number; data: Buffer }> {
  const length = file.readUInt32LE(12)
  const json = JSON.parse(file.toString('utf8', 20, 20 + length))
  const texture = json.textures[json.materials[0].pbrMetallicRoughness.baseColorTexture.index]
  const view = json.bufferViews[json.images[texture.extensions?.EXT_texture_webp?.source ?? texture.source].bufferView]
  const from = 28 + length + (view.byteOffset ?? 0)
  const { size, text } = await page.evaluate(
    async (url) => {
      const picture = await createImageBitmap(await (await fetch(url)).blob(), { colorSpaceConversion: 'none' })
      const canvas = Object.assign(document.createElement('canvas'), { width: picture.width, height: picture.height })
      const g = canvas.getContext('2d')!
      g.drawImage(picture, 0, 0)
      const { data } = g.getImageData(0, 0, picture.width, picture.height)
      let out = ''
      for (let i = 0; i < data.length; i += 32768) out += String.fromCharCode(...data.subarray(i, i + 32768))
      return { size: picture.width, text: btoa(out) }
    },
    `data:image/webp;base64,${file.subarray(from, from + view.byteLength).toString('base64')}`,
  )
  return { size, data: Buffer.from(text, 'base64') }
}

/** How much of an eye (0…1) is darker than the skin round it, and how many texels say so (the fewer of the two places). */
function darkShare(
  { size, data }: { size: number; data: Buffer },
  places: Float32Array,
  [x, y]: [number, number],
  [rx, ry]: [number, number],
): { share: number; texels: number } {
  const near: { off: number; z: number; light: number }[] = []
  for (let i = 0; i < size * size; i++) {
    const z = places[i * 3 + 2]!
    const off = Math.hypot((places[i * 3]! - x) / rx, (places[i * 3 + 1]! - y) / ry)
    if (z > 0 && off < ROUND[1]) near.push({ off, z, light: data[i * 4]! + data[i * 4 + 1]! + data[i * 4 + 2]! })
  }
  // (the middle of the eye: the rims of glasses stand before its edge)
  const middle = near.filter((t) => t.off < 0.5).map((t) => t.z)
  const front = Math.max(...middle)
  const skin = near.filter((t) => Math.abs(t.z - front) < DEEP)
  const round = skin
    .filter((t) => t.off > ROUND[0])
    .map((t) => t.light)
    .sort((a, b) => a - b)
  const inside = skin.filter((t) => t.off < 1)
  const dark = inside.filter((t) => t.light < round[round.length >> 2]! * DARK)
  return { share: dark.length / inside.length, texels: Math.min(inside.length, round.length) }
}

test('no dark remains of a painted eye are left under the drawn ones', async ({ page }) => {
  expect(files.length).toBeGreaterThanOrEqual(CAST * 2)
  expect(files.filter(({ file }) => !existsSync(file)).map(({ file }) => file)).toEqual([])
  for (const { file, eyes } of files) {
    const bytes = readFileSync(file)
    const picture = await pictureOf(page, bytes)
    const places = placesOf(readSkin(bytes), picture.size) as Float32Array
    for (const side of ['left', 'right'] as const) {
      const { share, texels } = darkShare(picture, places, eyes[side], eyes.size)
      expect.soft(texels, `${file}: texels at the ${side} eye`).toBeGreaterThan(ENOUGH)
      expect.soft(share, `${file}: the ${side} eye`).toBeLessThanOrEqual(LEFT)
    }
  }
})
