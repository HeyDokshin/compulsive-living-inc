/** What `dyes.e2e.ts` runs in the browser: the game's own dyer and formula, on a sheet of colours of its own. */
import {
  BufferAttribute,
  CanvasTexture,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
  type Texture,
} from 'three'
import type { ModelDef } from '../../src/engine/models/defs'
import { dyeRules, dyeSpot, type Dye, type Rgb } from '../../src/engine/models/skinDye'
import { gapTo, spotOf } from '../../src/engine/models/skinKinds'
import { DyeBake } from '../../src/engine/render/DyeBake'

type Skinned = NonNullable<ModelDef['skinned']>
/** Colours on a side of the sheet. */
const SIDE = 64
/** Where on the body the whole sheet lies (x and z; its heights come from the test). */
const X = 0.05
const Z = 0.1
/** As near to two surfaces as this (of 255), either may be the nearest one: the card counts with fewer digits. */
const TIE = 0.05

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
    const picture = dyer.dye(flat(y), map, def, rules)
    const got = bytes(picture.texture)
    let changed = 0
    let ties = 0
    let worst = { off: 0, rgb: colors[0]! }
    colors.forEach((rgb, i) => {
      const want = dyeSpot(def, rules, rgb, X, y, Z)
      if (want !== rgb) changed++
      if (tied(def, rgb, y)) return void ties++
      const off = Math.max(...want.map((c, k) => Math.abs(c * 255 - got[i * 4 + k]!)))
      if (off > worst.off) worst = { off, rgb }
    })
    picture.dispose()
    return { y, changed, ties, off: worst.off, at: worst.rgb.map((c) => Math.round(c * 255)) }
  })
}

/** Two dyed pictures, one of a sheet that somebody undyed is drawn with too; then the card loses its memory and comes back. */
async function lostAndBack(def: Skinned, dye: Dye) {
  const rules = dyeRules(def, dye.palette)
  await dyer.ready(rules)
  const [shown, unused] = [sheet(def).map, sheet(def).map] as const
  const scene = new Scene().add(new Mesh(new PlaneGeometry(2, 2), new MeshBasicMaterial({ map: shown, side: DoubleSide })))
  const camera = new OrthographicCamera()
  camera.position.z = 1
  renderer.render(scene, camera)
  const pictures = [shown, unused].map((map) => dyer.dye(flat(1.2), map, def, rules))
  const before = pictures.map((p) => bytes(p.texture))
  const onCard = () => [shown, unused].map((map) => renderer.properties.has(map))
  const was = onCard()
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
  const after = pictures.map((p) => bytes(p.texture))
  renderer.render(scene, camera)
  const now = onCard()
  for (const p of pictures) p.dispose()
  const off = after.map((b, i) => b.reduce((n, v, k) => n + Number(v !== before[i]![k]), 0))
  return { off, dark: after.map((b) => b.filter((_, i) => i % 4 < 3).every((v) => v === 0)), was, now, error: renderer.getContext().getError() }
}

export const page = { formula, lostAndBack }
export type DyesPage = typeof page
Object.assign(globalThis, { dyes: page })
