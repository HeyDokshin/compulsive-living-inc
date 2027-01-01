/** What `dyes.e2e.ts` runs in the browser: the game's own dyer and formula, on a sheet of colours of its own. */
import { BufferAttribute, CanvasTexture, PlaneGeometry, SRGBColorSpace, WebGLRenderer, type Texture } from 'three'
import type { ModelDef } from '../../src/engine/models/defs'
import { MarkDefSchema } from '../../src/engine/models/markDefs'
import { marksOn } from '../../src/engine/models/marks'
import { dyeRules, dyeSpot, type Dye, type Rgb } from '../../src/engine/models/skinDye'
import { gapTo, spotOf } from '../../src/engine/models/skinKinds'
import { DyeBake } from '../../src/engine/render/DyeBake'

type Skinned = NonNullable<ModelDef['skinned']>
/** Colours on a side of the sheet. */
const SIDE = 64
const SHEET = { width: SIDE, height: SIDE }
/** Where on the body the whole sheet lies (x and z; its heights come from the test). */
const X = 0.05
const Z = 0.1
/** As near to two surfaces as this (of 255), either may be the nearest one: the card counts with fewer digits. */
const TIE = 0.05
/**
 * A card may read a colour of the picture off by so much (of 255): Mesa's software one, under Firefox and WebKit on GitHub, turns
 * the picture's sRGB into light with fewer digits. A dye makes that several times larger, and between two surfaces it picks the other.
 */
const READ = 0.5
const CORNERS = [-READ, READ].flatMap((r) => [-READ, READ].flatMap((g) => [-READ, READ].map((b) => [r, g, b] as const)))

/** The same row of chances every time. */
function row(seed: number): () => number {
  let s = seed
  return () => ((s = (s * 48271) % 2147483647) - 1) / 2147483646
}

/** Colours round those of the surfaces, lighter and darker, and a little off. */
function sheet(def: Skinned): { map: Texture; colors: Rgb[] } {
  const random = row(7)
  const canvas = Object.assign(document.createElement('canvas'), { width: SIDE, height: SIDE })
  const g = canvas.getContext('2d')!
  const image = g.createImageData(SIDE, SIDE)
  const colors = Array.from({ length: SIDE * SIDE }, (_, i) => {
    const { rgb } = spotOf(def.surfaces![Math.floor(random() * def.surfaces!.length)]!)
    const light = 0.4 + random() * 0.8
    image.data.set([...rgb.map((c) => c * light + random() * 30 - 15), 255], i * 4)
    return [...image.data.slice(i * 4, i * 4 + 3)].map((c) => c / 255) as unknown as Rgb
  })
  g.putImageData(image, 0, 0)
  return { map: Object.assign(new CanvasTexture(canvas), { flipY: false, colorSpace: SRGBColorSpace }), colors }
}

/** A flat body with the whole sheet on it, all of it at one height. */
function flat(y: number): PlaneGeometry {
  const geometry = new PlaneGeometry(1, 1)
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([X, y, Z, X, y, Z, X, y, Z, X, y, Z]), 3))
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2))
  return geometry
}

function tied(def: Skinned, rgb: Rgb, y: number): boolean {
  const [r, g, b] = rgb.map((c) => c * 255) as [number, number, number]
  const gaps = def.surfaces!.map((s) => Math.sqrt(gapTo(spotOf(s), r, g, b, y, X, Z))).sort((a, b) => a - b)
  return gaps[1]! - gaps[0]! < TIE
}

const renderer = new WebGLRenderer()
const dyer = new DyeBake(renderer)

function bytes({ renderTarget }: Texture): Uint8Array {
  const { width, height } = renderTarget!
  const out = new Uint8Array(width * height * 4)
  renderer.readRenderTargetPixels(renderTarget as never, 0, 0, width, height, out)
  return out
}

/** At each height: how many of the sheet's colours the dye changes, and the most (of 255) the card is off from the formula. */
async function formula(def: Skinned, dye: Dye, heights: readonly number[]) {
  const rules = dyeRules(def, dye.palette)
  const { map, colors } = sheet(def)
  await dyer.ready(rules)
  return heights.map((y) => {
    const picture = dyer.dye(flat(y), map, SHEET, def, rules)
    const got = bytes(picture.texture)
    let changed = 0
    let ties = 0
    let worst = { off: 0, rgb: colors[0]! }
    colors.forEach((rgb, i) => {
      const want = dyeSpot(def, rules, rgb, X, y, Z)
      if (want !== rgb) changed++
      if (tied(def, rgb, y)) return void ties++
      // (how far the card is outside of what the formula gives for the colour and for those right round it)
      const round = [want, ...CORNERS.map((by) => dyeSpot(def, rules, rgb.map((c, k) => c + by[k]! / 255) as unknown as Rgb, X, y, Z))]
      const off = Math.max(
        ...want.map((_, k) => {
          const all = round.map((c) => c[k]! * 255)
          return Math.max(Math.min(...all) - got[i * 4 + k]!, got[i * 4 + k]! - Math.max(...all))
        }),
      )
      if (off > worst.off) worst = { off, rgb }
    })
    picture.dispose()
    return { y, changed, ties, off: worst.off, at: worst.rgb.map((c) => Math.round(c * 255)) }
  })
}

/** A dyed picture; then the card loses its memory and comes back. */
async function lostAndBack(def: Skinned, dye: Dye) {
  const rules = dyeRules(def, dye.palette)
  await dyer.ready(rules)
  const picture = dyer.dye(flat(1.2), sheet(def).map, SHEET, def, rules)
  const before = bytes(picture.texture)
  const card = renderer.getContext().getExtension('WEBGL_lose_context')!
  const heard = (name: string) => new Promise((done) => renderer.domElement.addEventListener(name, done, { once: true }))
  const lost = heard('webglcontextlost')
  card.loseContext()
  await lost
  // (the card may come back once all who listen have been told)
  await new Promise((done) => setTimeout(done, 50))
  const back = heard('webglcontextrestored')
  card.restoreContext()
  await back
  const after = bytes(picture.texture)
  picture.dispose()
  const off = after.reduce((n, v, k) => n + Number(v !== before[k]), 0)
  return { off, dark: after.filter((_, i) => i % 4 < 3).every((v) => v === 0), error: renderer.getContext().getError() }
}

/** Half as wide as the flat face, and from where to where it is high. */
const FACE = { half: 0.4, low: 1, high: 1.5 }

/** A face all of one colour with a dot in `ink` on each cheek: its colours at the dots and between them, and how many places are black. */
async function marked(def: Skinned, face: string, ink: string) {
  const { half, low, high } = FACE
  const z = def.eyes!.front + 0.05
  const geometry = new PlaneGeometry(1, 1)
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-half, high, z, half, high, z, -half, low, z, half, low, z]), 3))
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array([0, 1, 1, 1, 0, 0, 1, 0]), 2))
  const canvas = Object.assign(document.createElement('canvas'), SHEET)
  const g = canvas.getContext('2d')!
  g.fillStyle = face
  g.fillRect(0, 0, SIDE, SIDE)
  const map = Object.assign(new CanvasTexture(canvas), { flipY: false, colorSpace: SRGBColorSpace })
  const dot = MarkDefSchema.parse({ id: 'ci:dot', on: 'cheeks', color: ink, strength: 1, shape: [{ dot: [0, 0], r: [0.3, 0.3] }] })
  const marks = marksOn(def, { marks: [{ id: dot.id, color: ink, strength: 1 }] }, () => dot)
  await dyer.ready([])
  const picture = dyer.dye(geometry, map, SHEET, def, [], marks)
  const got = bytes(picture.texture)
  picture.dispose()
  const at = (x: number, y: number) => {
    const [i, j] = [((x + half) / (2 * half)) * SIDE, ((y - low) / (high - low)) * SIDE].map(Math.floor) as [number, number]
    return [...got.slice((j * SIDE + i) * 4, (j * SIDE + i) * 4 + 3)]
  }
  const { at: middle, about } = marks[0]!
  return {
    dots: [at(middle[0], middle[1]), at(2 * about! - middle[0], middle[1])],
    between: at(about!, middle[1]),
    black: got.filter((v, i) => i % 4 === 0 && !(v + got[i + 1]! + got[i + 2]!)).length,
  }
}

export const page = { formula, lostAndBack, marked }
export type DyesPage = typeof page
Object.assign(globalThis, { dyes: page })
