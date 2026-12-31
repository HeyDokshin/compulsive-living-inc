// A relief as strong as the neighbours' for a character's finished files, in place:
// node tools/models/relief.mjs content/<pack>/models/<key>.glb content/<pack>/models/<key>_light.glb …
// Only the normal map changes: the colour picture, the mesh, its weights and the skeleton are carried over byte for byte.
// It is the last step, after skin_pictures.mjs: a colour picture changed later wants it again. It never reads the normal map it
// replaces, so running it twice gives the same file. It takes:
// - the shape the thinning took away: the skin of the unthinned source (`src` in characters.json, in incoming/) against the
//   file's, texel by texel (both share one picture);
// - the source's own normal map, which is right but far too faint;
// - fine lines of the colour picture (creases, threads, strands), told from painted patterns (slopes.mjs);
// - where all of that is too little, a grain of the stuff itself: strands of fur, threads and dents of cloth, pores of leather.
// Clothes and fur are brought to GOAL; metal, glass and noses keep the source's relief as it is. What a texel is made of, and
// where the eyes and the mouth are, comes from the character's entry in content/<pack>/models.json5: round them it is smooth.
//
// node tools/models/relief.mjs --measure file.glb … only says how far each file's relief leans (mean, degrees).
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import JSON5 from 'json5'
import { KINDS, kindFinder, SAMPLED } from '../../src/engine/models/skinKinds.ts'
import { open, packedPicture, packWebp, unpack, withPictures } from './pictures.mjs'
import { openGlb, readSkin } from './skin_glb.mjs'
import { compose, detailOf, grainOf, groundOf, insideOf, linesOf, reliefOf, shapeLost, slopesOf, tilt } from './slopes.mjs'
import { fillGaps, placesOf } from './texels.mjs'

const ROOT = resolve(import.meta.dirname, '../..')
/**
 * Mean tilt of the packed relief (degrees): a little over the median of the twelve villagers, 11.9 over clothes and 8.2 over
 * fur in the full files, 10.8 and 7.8 in the light ones (`--measure`). `within`: so near is near enough.
 */
const GOAL = { full: { clothes: 12.2, fur: 8.5 }, light: { clothes: 11.1, fur: 8.1 }, within: 0.15 }
const CLOTHES = ['wool', 'cloth', 'leather']
const FUR = ['fur', 'hair']
/** Packing flattens what is fine: the relief is packed, measured and laid stronger, so many times at most. */
const TRIES = 8
/** @type {Record<string, 'strands' | 'threads' | 'pores'>} */
const STUFF = { wool: 'strands', cloth: 'threads', leather: 'pores', fur: 'strands', hair: 'strands' }
/** At 0.9 the packed relief is almost twice as large, and no eye tells them apart at a talk's distance. */
const QUALITY = 0.8

/** The character a file is of: its entry in the pack's models. @param {string} path */
function entryOf(path) {
  const key = basename(path, '.glb').replace(/_light$/, '')
  const pack = dirname(dirname(resolve(path)))
  const id = `${basename(pack)}:${key}`
  /** @type {any[]} */
  const models = JSON5.parse(readFileSync(join(pack, 'models.json5'), 'utf8'))
  const skinned = models.find((m) => m.id === id)?.skinned
  if (!skinned) throw new Error(`relief: no character ${id} in ${pack}/models.json5`)
  return { key, skinned }
}

/**
 * How far a relief is from what it was to lean, in words (none: it is there). What a character has none of is NaN.
 * @param {{ clothes: number, fur: number }} goal @param {Record<string, number>} got from `tiltsOf`
 */
export const missed = (goal, got) =>
  /** @type {const} */ (['clothes', 'fur']).flatMap((what) => {
    const lean = Number(got[what])
    return Math.abs(goal[what] - lean) > GOAL.within ? [`${what} ${lean.toFixed(1)} instead of ${goal[what]}`] : []
  })

/**
 * What every texel is made of, by the numbers of `KINDS`, read from a copy as small as the game's; what no surface names is
 * cloth, free ground is -1.
 * @param {import('./texels.mjs').Picture} color @param {any} places @param {any} surfaces
 */
export function kindsOf({ size, data }, places, surfaces) {
  const kinds = new Int8Array(size * size).fill(-1)
  /** @type {(...of: number[]) => number} */
  const find = kindFinder(surfaces ?? [])
  const block = Math.max(1, size / SAMPLED)
  for (let i = 0; i < kinds.length; i++) {
    if (Number.isNaN(places[i * 3])) continue
    const x0 = Math.floor((i % size) / block) * block
    const y0 = Math.floor(i / size / block) * block
    /** @type {any} */
    const sum = [0, 0, 0]
    for (let y = y0; y < y0 + block; y++) for (let x = x0; x < x0 + block; x++) for (let k = 0; k < 3; k++) sum[k] += data[(y * size + x) * 4 + k]
    const all = block ** 2
    const kind = find(sum[0] / all, sum[1] / all, sum[2] / all, places[i * 3 + 1], places[i * 3], places[i * 3 + 2])
    kinds[i] = kind < 0 ? KINDS.indexOf('cloth') : kind
  }
  return kinds
}

const HARD = new Set(['metal', 'gloss'].map((name) => KINDS.indexOf(/** @type {any} */ (name))))
/** So far (texels of a picture of 1024) round glass and metal nothing is made strong: there a kind is often told wrong. */
const ROUND_HARD = 8

/**
 * The kinds with those of glass and metal spread a little over what they are set in.
 * @param {Int8Array} kinds @param {import('./slopes.mjs').Ground} ground
 */
function hardFirst(kinds, { size, joined }) {
  let now = kinds
  for (let r = 0; r < (ROUND_HARD * size) / 1024; r++) {
    const next = now.slice()
    for (let i = size; i < now.length - size; i++) {
      if (/** @type {number} */ (now[i]) < 0 || HARD.has(/** @type {number} */ (now[i]))) continue
      const by = [i - 1, i + 1, i - size, i + size].find((j) => HARD.has(/** @type {number} */ (now[j])) && joined(i, j))
      if (by !== undefined) next[i] = /** @type {number} */ (now[by])
    }
    now = next
  }
  return now
}

/** From 0 at `low` to 1 at `high`, softly. @param {number} low @param {number} high @param {number} v */
const rise = (low, high, v) => {
  const t = Math.min(1, Math.max(0, (v - low) / (high - low)))
  return t * t * (3 - 2 * t)
}
/** How much relief the face keeps, and how far it reaches round the eyes and the mouth (times the way between them). */
const FACE = { keeps: 0.45, wide: 2.6, tall: 1.6 }
/** Up to so many sizes of an eye or a mouth round it there is no relief, and from so many on as much as the face has. */
const [EYE_SMOOTH, EYE_WHOLE, MOUTH_SMOOTH, MOUTH_WHOLE] = [1.7, 2.9, 1.1, 2.2]

/**
 * How much of the relief each texel keeps: none at the eyes and the mouth, which the game draws there.
 * @param {any} places @param {any} skinned the character's entry
 */
export function calmOf(places, { eyes, mouth }) {
  const calm = new Float32Array(places.length / 3).fill(1)
  if (!eyes) return calm
  const middle = [(eyes.left[0] + eyes.right[0]) / 2, mouth ? (eyes.left[1] + mouth.at[1]) / 2 : eyes.left[1]]
  const half = [(Math.abs(eyes.left[0] - eyes.right[0]) / 2) * FACE.wide, mouth ? Math.abs(eyes.left[1] - mouth.at[1]) * FACE.tall : eyes.size[1] * 5]
  for (let i = 0; i < calm.length; i++) {
    const [x, y, z] = [places[i * 3], places[i * 3 + 1], places[i * 3 + 2]]
    if (!(z > 0)) continue
    /** @param {any} at @param {any} size */
    const off = (at, size) => Math.hypot((x - at[0]) / size[0], (y - at[1]) / size[1])
    let keep = FACE.keeps + (1 - FACE.keeps) * rise(0.7, 1.1, off(middle, half))
    for (const eye of [eyes.left, eyes.right]) keep *= rise(EYE_SMOOTH, EYE_WHOLE, off(eye, eyes.size))
    if (mouth) keep *= rise(MOUTH_SMOOTH, MOUTH_WHOLE, off(mouth.at, [mouth.wide, mouth.wide]))
    calm[i] = keep
  }
  return calm
}

/**
 * Mean tilt of a relief (degrees) by what the texels are made of: `clothes`, `fur`, and every kind. The face is left out:
 * it is smooth on purpose.
 * @param {import('./texels.mjs').Picture} relief @param {Int8Array} kinds @param {Float32Array} calm from `calmOf`
 */
export function tiltsOf(relief, kinds, calm) {
  /** @type {any} */
  const { at } = slopesOf(relief, relief.size)
  /** @param {readonly string[]} names */
  const mean = (names) => {
    let [sum, n] = [0, 0]
    for (let i = 0; i < kinds.length; i++) {
      if (calm[i] !== 1 || !names.includes(KINDS[/** @type {number} */ (kinds[i])] ?? '')) continue
      sum += tilt(at[i * 2], at[i * 2 + 1])
      n++
    }
    // (a few texels of a kind are only a smear of a neighbour)
    return n > kinds.length * 0.004 ? sum / n : NaN
  }
  return { clothes: mean(CLOTHES), fur: mean(FUR), ...Object.fromEntries(KINDS.map((k) => [`(${k})`, mean([k])])) }
}

/** The source's mesh, which is not packed. @param {Uint8Array} bytes */
function sourceSkin(bytes) {
  const { json, bin } = openGlb(bytes)
  const [prim] = json.meshes[0].primitives
  /** @param {number} i @param {number} parts */
  const read = (i, parts) => {
    const a = json.accessors[i]
    const view = json.bufferViews[a.bufferView]
    const Kind = /** @type {any} */ ({ 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array })[a.componentType]
    if (!Kind || view.extensions || view.byteStride) throw new Error('relief: a source laid out in a way not known here')
    const from = bin.byteOffset + (view.byteOffset ?? 0) + (a.byteOffset ?? 0)
    return Array.from(new Kind(bin.buffer.slice(from, from + a.count * parts * Kind.BYTES_PER_ELEMENT)))
  }
  const [position, normal, uv] = [read(prim.attributes.POSITION, 3), read(prim.attributes.NORMAL, 3), read(prim.attributes.TEXCOORD_0, 2)]
  return { position, normal, uv, joints: [], weights: [], index: read(prim.indices, 1) }
}

/** A character's file as this tool looks at it. @param {import('@playwright/test').Page} page @param {string} path */
async function read(page, path) {
  const file = readFileSync(path)
  const { key, skinned } = entryOf(path)
  const pictures = open(file)
  const color = await unpack(page, packedPicture(pictures, pictures.color))
  const skin = readSkin(file)
  const places = placesOf(skin, color.size)
  const kinds = kindsOf(color, places, skinned.surfaces)
  const calm = calmOf(places, skinned)
  const packed = packedPicture(pictures, pictures.relief).data
  /** @param {Buffer} data a packed relief */
  const tilts = async (data) => tiltsOf(await unpack(page, { mime: 'image/webp', data }), kinds, calm)
  return { file, key, pictures, color, skin, places, kinds, calm, packed, tilts }
}

/** How far the relief of a file leans (`tiltsOf`). @param {import('@playwright/test').Page} page @param {string} path */
export async function measure(page, path) {
  const { packed, tilts } = await read(page, path)
  return tilts(packed)
}

/** @param {readonly string[]} paths @param {boolean} onlyMeasure */
async function main(paths, onlyMeasure) {
  const { chromium } = await import('@playwright/test')
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    const page = await browser.newPage()
    const table = JSON.parse(readFileSync(join(ROOT, 'tools/models/characters.json'), 'utf8'))
    for (const path of paths) {
      const { file, key, pictures, color, skin, places, kinds, calm, packed, tilts } = await read(page, path)
      const { size } = color
      /** @param {Record<string, number>} of */
      const said = (of) =>
        Object.entries(of)
          .flatMap(([name, v]) => (Number.isNaN(v) ? [] : [`${name} ${v.toFixed(1)}`]))
          .join(' ')
      if (onlyMeasure) {
        console.log(path, size, packed.length, said(await tilts(packed)))
        continue
      }
      const from = table[key]?.src && join(ROOT, table[key].src)
      if (!from || !existsSync(from)) throw new Error(`relief: no source of ${key} (${from ?? 'not in characters.json'})`)
      const sourceFile = readFileSync(from)
      const source = sourceSkin(sourceFile)
      const sourcePictures = open(sourceFile)
      const ground = groundOf(places, size)
      const normals = placesOf(skin, size, skin.normal)
      const before = groundOf(placesOf(source, size), size)
      const shape = shapeLost(ground, normals, before, placesOf(source, size, source.normal), Boolean(table[key].raise))
      const own = slopesOf(await unpack(page, packedPicture(sourcePictures, sourcePictures.relief)), size)
      const laidAs = hardFirst(kinds, ground)
      const { lines, edges } = linesOf(color, ground)
      // (what is painted on glass and metal is its shine)
      laidAs.forEach((kind, i) => HARD.has(kind) && lines.at.fill(0, i * 2, i * 2 + 2))
      const detail = detailOf(own, lines, edges)
      insideOf(ground).forEach((/** @type {number} */ share, /** @type {number} */ i) => {
        for (const { at } of [detail, shape]) for (const k of [0, 1]) /** @type {any} */ (at)[i * 2 + k] *= share
      })
      const grain = grainOf(ground, normals, (i) => STUFF[KINDS[/** @type {number} */ (kinds[i])] ?? ''] ?? null)
      const goal = path.endsWith('_light.glb') ? GOAL.light : GOAL.full
      let { clothes, fur } = goal
      /** @type {Buffer} */
      let now = packed
      /** @type {ReturnType<typeof compose>['strength']} */
      let strength = new Map()
      /** @type {string[]} */
      let off = []
      for (let k = 0; k < TRIES; k++) {
        const goals = new Map(
          [...CLOTHES.map((name) => [name, clothes]), ...FUR.map((name) => [name, fur])].map(([name, v]) => [
            KINDS.indexOf(/** @type {any} */ (name)),
            Number(v),
          ]),
        )
        const laid = compose({ shape, detail, grain, kinds: laidAs, goals, calm })
        strength = laid.strength
        const relief = reliefOf(laid.slopes)
        fillGaps(relief, (i) => !Number.isNaN(places[i * 3]))
        now = await packWebp(page, relief, QUALITY)
        const got = await tilts(now)
        off = missed(goal, got)
        if (!off.length) break
        // (near the goal by shorter steps: packing answers unevenly, and by whole ones it goes to and fro. NaN: there is none of it)
        const step = k < 2 ? 1 : 0.5
        clothes += (goal.clothes - got.clothes) * step || 0
        fur += (goal.fur - got.fur) * step || 0
      }
      const done = withPictures(file, new Map([[pictures.relief, now]]))
      writeFileSync(path, done)
      console.log(path, file.length, '->', done.length, 'relief', packed.length, '->', now.length)
      console.log('  was', said(await tilts(packed)), '\n  now', said(await tilts(now)))
      if (off.length) {
        console.error(`relief: ${path} MISSED its goal: ${off.join(', ')}`)
        process.exitCode = 1
      }
      console.log('  strength', [...strength].map(([kind, of]) => `${KINDS[kind]} ${of.detail.toFixed(1)}+${of.grain.toFixed(2)}`).join(' '))
    }
  } finally {
    await browser.close()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { measure: { type: 'boolean', default: false } } })
  if (!positionals.length) throw new Error('usage: node tools/models/relief.mjs [--measure] content/<pack>/models/<key>.glb …')
  await main(positionals, values.measure)
}
