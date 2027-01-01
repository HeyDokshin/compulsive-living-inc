/** Pictures dyed on the graphics card: what is drawn into what, what is left as it was, and what a lost card costs. */
import { BufferGeometry, SRGBColorSpace, Texture, type Color, type Mesh, type ShaderMaterial, type Vector2, type Vector4, type WebGLRenderTarget } from 'three'
import { expect, it, vi } from 'vitest'
import { DYE_CHANNELS, ModelDefSchema } from '../../../src/engine/models/defs'
import { MARK_TILE, MarkDefSchema } from '../../../src/engine/models/markDefs'
import { marksOn } from '../../../src/engine/models/marks'
import { dyeRules } from '../../../src/engine/models/skinDye'
import { DyeBake, MOST_SURFACES, PADDING } from '../../../src/engine/render/DyeBake'
import { repoJson5 } from '../../helpers/content'

const DEF = ModelDefSchema.parse({
  id: 'a:b',
  skinned: {
    surfaces: [
      { color: '#cda171', is: 'fur', from: 1, dye: 's' },
      { color: '#4060a0', is: 'cloth', to: 1, dye: 't' },
      { color: '#604030', is: 'leather' },
    ],
    eyes: { left: [0.1, 1.3], right: [-0.1, 1.3], size: [0.03, 0.04], front: 0.05, lid: '#cda171' },
  },
}).skinned!

/** A graphics card that only writes down what it is told to draw, and into what. */
function card() {
  const canvas = new EventTarget()
  const card = { lost: false }
  let target: WebGLRenderTarget | null = null
  const drawn: Array<{ into: WebGLRenderTarget | null; geometry: BufferGeometry; uniforms: Record<string, unknown>; corners: boolean; source: string }> = []
  const gl = {
    domElement: canvas,
    autoClear: false,
    info: { render: { calls: 7, triangles: 70 } },
    getContext: () => ({ isContextLost: () => card.lost }),
    getRenderTarget: () => target,
    setRenderTarget: (t: WebGLRenderTarget | null) => void (target = t),
    getClearColor: (c: Color) => c.set('#123456'),
    getClearAlpha: () => 0.5,
    setClearColor: vi.fn(),
    render(scene: { children: Mesh<BufferGeometry, ShaderMaterial>[] }) {
      const [mesh, corners] = scene.children as [Mesh<BufferGeometry, ShaderMaterial>, Mesh]
      const uniforms = Object.fromEntries(Object.entries(mesh.material.uniforms).map(([k, u]) => [k, u.value as unknown]))
      drawn.push({ into: target, geometry: mesh.geometry, uniforms, corners: corners.visible, source: mesh.material.fragmentShader })
      gl.info.render.calls++
    },
  }
  return { gl, canvas, card, drawn, target: () => target, bake: new DyeBake(gl as never) }
}
const SIZE = { width: 1024, height: 512 }
const picture = () => Object.assign(new Texture(SIZE as never), { anisotropy: 4 })
/** Its patterns have come (there is nothing here to draw them with). */
const tilesOf = (bake: DyeBake, ...patterns: string[]) => Object.assign(bake, { pixels: new Map(patterns.map((p) => [p, new Uint8Array(MARK_TILE ** 2)])) })
const RULES = dyeRules(DEF, { s: '#ffffff' })

it('the body is drawn flat over its picture, then its edges run out into a picture of the same size with smaller copies', () => {
  const { bake, drawn, gl, target } = card()
  const [geometry, map] = [new BufferGeometry(), picture()]
  const { texture } = bake.dye(geometry, map, SIZE, DEF, RULES)
  expect(drawn).toHaveLength(2)
  const [spread, last] = drawn as [(typeof drawn)[0], (typeof drawn)[0]]
  expect(spread.geometry).toBe(geometry)
  expect([spread.corners, last.corners]).toEqual([true, false])
  expect(last.uniforms).toMatchObject({ uMap: map, uDyed: spread.into!.texture })
  expect(last.into!.texture).toBe(texture)
  expect([last.into!.width, last.into!.height]).toEqual([1024, 512])
  expect(texture).toMatchObject({ generateMipmaps: true, minFilter: map.minFilter, colorSpace: SRGBColorSpace, anisotropy: 4 })
  expect(PADDING).toBeGreaterThanOrEqual(4)
  // (and nobody sees that something else was drawn meanwhile)
  expect(target()).toBeNull()
  expect(gl.autoClear).toBe(false)
  expect(gl.info.render).toEqual({ calls: 7, triangles: 70 })
  expect((gl.setClearColor.mock.lastCall![0] as Color).getHexString()).toBe('123456')
})

it('only the surfaces of a dyed channel are dyed', () => {
  const { bake, drawn } = card()
  bake.dye(new BufferGeometry(), picture(), SIZE, DEF, RULES)
  const { uCount, uPlace, uEyeFront } = drawn[0]!.uniforms as { uCount: number; uPlace: Vector4[]; uEyeFront: number }
  expect(uCount).toBe(3)
  expect(uPlace.slice(0, 3).map((p) => p.w)).toEqual([1, -1, -1])
  // (eyes painted in the picture stay)
  expect(uEyeFront).toBe(0.05)
})

it('marks go into the picture with the dyes, only where there are any, and their sheet goes with the picture', () => {
  const { bake, drawn, canvas } = card()
  const dot = { color: '#ff0000', shape: [{ dot: [0, 0], r: [0.2, 0.2] }] }
  const defs = new Map(['blush', 'heart'].map((id) => [id, MarkDefSchema.parse({ id, on: id === 'heart' ? 'cheek' : 'cheeks', ...dot })]))
  const laid = (...ids: string[]) => marksOn(DEF, { marks: ids.map((id) => ({ id })) }, (id) => defs.get(id))
  const told = () => {
    const { uMarkCount, uMarks, uMarkBare, uMarkEdge } = drawn[0]!.uniforms as {
      uMarkCount: number
      uMarks: Texture | null
      uMarkBare: Vector4[]
      uMarkEdge: Vector4[]
    }
    return { count: uMarkCount, sheet: uMarks, on: uMarkBare[0]!.toArray().slice(0, 3), about: uMarkEdge.slice(0, 2).map((e) => e.x) }
  }
  const marked = bake.dye(new BufferGeometry(), picture(), SIZE, DEF, [], laid('blush', 'heart'))
  const { count, sheet, on, about } = told()
  expect(count).toBe(2)
  expect(sheet!.image).toMatchObject({ width: MARK_TILE, height: MARK_TILE, depth: 2 })
  // (fur, and neither the coat nor the leather)
  expect(on).toEqual([0xcda171, -1, -1])
  // (the blush on both cheeks, the heart on one)
  expect(about[0]).toBe(0)
  expect(about[1]).toBeGreaterThan(1e3)
  drawn.length = 0
  bake.dye(new BufferGeometry(), picture(), SIZE, DEF, RULES)
  expect(told()).toMatchObject({ count: 0, sheet: null })
  // (a card that lost its memory draws them again)
  drawn.length = 0
  canvas.dispatchEvent(new Event('webglcontextrestored'))
  expect(told()).toMatchObject({ count: 2, sheet })
  let gone = 0
  sheet!.addEventListener('dispose', () => void gone++)
  marked.dispose()
  expect(gone).toBe(1)
})

it('marks wait for the whole picture: on a tiny one in its place they stood in a square of its own colour', () => {
  const { bake, drawn } = card()
  const mark = MarkDefSchema.parse({ id: 'heart', on: 'cheek', color: '#ff0000', shape: [{ dot: [0, 0], r: [0.2, 0.2] }] })
  const map = picture()
  const { draw } = bake.dye(
    new BufferGeometry(),
    map,
    SIZE,
    DEF,
    [],
    marksOn(DEF, { marks: [{ id: 'heart' }] }, () => mark),
  )
  const marks = () => drawn.at(-2)!.uniforms.uMarkCount
  expect(marks()).toBe(1)
  map.image = { width: 64, height: 32 } as never
  draw()
  expect(marks()).toBe(0)
  // (the card has the whole one again, and the page has let go of it)
  map.image = null as never
  map.userData.size = SIZE
  draw()
  expect(marks()).toBe(1)
})

it('a dyed picture is made larger or smaller where it is: whoever wears it need not know', () => {
  const { bake, drawn } = card()
  const { texture, draw } = bake.dye(new BufferGeometry(), picture(), SIZE, DEF, RULES)
  let freed = 0
  texture.addEventListener('dispose', () => void freed++)
  draw({ width: 512, height: 256 })
  const { into, uniforms } = drawn.at(-1)!
  expect([into!.texture === texture, into!.width, into!.height, (uniforms.uSize as Vector2).toArray()]).toEqual([true, 512, 256, [512, 256]])
  draw()
  expect([drawn.at(-1)!.into!.width, freed]).toEqual([512, 0])
})

it('needs no more uniforms than every graphics card has', () => {
  const { bake, drawn } = card()
  bake.dye(new BufferGeometry(), picture(), SIZE, DEF, RULES)
  // (a vector each, and each of an array; samplers have a room of their own)
  const count = [...drawn[0]!.source.matchAll(/uniform (?:\w+p )?(?:float|int|vec\d) ([^;]+);/g)]
    .flatMap(([, names]) => names!.split(','))
    .reduce((sum, name) => sum + Number(/\[(\d+)\]/.exec(name)?.[1] ?? 1), 0)
  /** What three puts before every shader: the view's matrix, the camera's place, whether it is flat. */
  const OWN = 6
  expect(count).toBeGreaterThan(MOST_SURFACES * 3)
  expect(count + OWN).toBeLessThanOrEqual(224)
})

it('a graphics card that lost its memory gets every picture there still is again', () => {
  const { bake, canvas, drawn } = card()
  const [stays, gone] = [bake.dye(new BufferGeometry(), picture(), SIZE, DEF, RULES), bake.dye(new BufferGeometry(), picture(), SIZE, DEF, RULES)]
  gone.dispose()
  drawn.length = 0
  canvas.dispatchEvent(new Event('webglcontextrestored'))
  expect(drawn).toHaveLength(2)
  expect(drawn[1]!.into!.texture).toBe(stays.texture)
  bake.dispose()
  canvas.dispatchEvent(new Event('webglcontextrestored'))
  expect(drawn).toHaveLength(2)
})

it('one dyed while the card is lost is drawn when it is back, and not before', () => {
  const { bake, canvas, card: graphics, drawn } = card()
  graphics.lost = true
  const { texture, draw } = bake.dye(new BufferGeometry(), picture(), SIZE, DEF, RULES)
  draw()
  expect(drawn).toHaveLength(0)
  graphics.lost = false
  canvas.dispatchEvent(new Event('webglcontextrestored'))
  expect(drawn[1]!.into!.texture).toBe(texture)
})

it('what the lost card had is let go of with it, not from the new one', () => {
  const { bake, canvas, drawn } = card()
  const freed: unknown[] = []
  const { texture } = bake.dye(new BufferGeometry(), picture(), SIZE, DEF, RULES)
  texture.renderTarget!.addEventListener('dispose', () => void freed.push(texture))
  freed.length = drawn.length = 0
  canvas.dispatchEvent(new Event('webglcontextlost'))
  expect(freed).toEqual([texture])
  freed.length = 0
  canvas.dispatchEvent(new Event('webglcontextrestored'))
  expect(drawn[1]!.into!.texture).toBe(texture)
  expect(freed).toEqual([])
  bake.dispose()
  canvas.dispatchEvent(new Event('webglcontextlost'))
  expect(freed).toEqual([])
})

it('is as big as in the file with the tiny picture in its place, and is drawn once more when told to', () => {
  const { bake, drawn } = card()
  const { texture, draw } = bake.dye(new BufferGeometry(), new Texture({ width: 64, height: 64 } as never), SIZE, DEF, RULES)
  const sizes = () => drawn.map((d) => (d.uniforms.uSize as Vector2).toArray())
  expect([texture.renderTarget!.width, texture.renderTarget!.height]).toEqual([1024, 512])
  expect(sizes()).toEqual([
    [1024, 512],
    [1024, 512],
  ])
  draw()
  expect(drawn).toHaveLength(4)
  expect(drawn[3]!.into!.texture).toBe(texture)
})

it('no character has more surfaces than are looked at', () => {
  for (const pack of ['player', 'villagers', 'events', 'shop', 'onboarding', 'museum'])
    for (const m of repoJson5<{ id: string; skinned?: { surfaces?: unknown[] } }[]>(`content/${pack}/models.json5`))
      expect(m.skinned?.surfaces?.length ?? 0, m.id).toBeLessThanOrEqual(MOST_SURFACES)
})

it('a patch lies where the model says, before or behind, in its colour and with its own pattern', () => {
  const sewn = { ...DEF, patches: { chestPatch: [0.1, 0.8, 0.08], backPatch: [0, 0.7, 0.12] } } as typeof DEF
  const hearts = { quality: 'patterned', color: '#ff0000', pattern: 'hearts' } as const
  const told = (clothing: Parameters<typeof dyeRules>[2]) => {
    const { bake, drawn } = card()
    tilesOf(bake, 'dots', 'hearts')
    bake.dye(new BufferGeometry(), picture(), SIZE, sewn, dyeRules(sewn, {}, clothing))
    const { uPatchAt, uPatchOf } = drawn[0]!.uniforms as Record<string, Vector4[]>
    return { at: uPatchAt!.map((v) => v.toArray()), of: uPatchOf!.map((v) => v.toArray()) }
  }
  const both = told({ t: { ...hearts, pattern: 'dots' }, chestPatch: hearts, backPatch: { quality: 'normal', color: '#0000ff' } })
  expect(both.at).toEqual([
    [0.1, 0.8, 0.08, 1],
    [0, 0.7, 0.12, -1],
  ])
  expect(both.of).toEqual([
    [1, 0, 0, 1],
    [0, 0, 1, -1],
  ])
  // (there is none where nothing is sewn on)
  expect(told({ backPatch: hearts }).at.map((v) => v[3])).toEqual([0, -1])
  expect(told({ t: hearts }).at.map((v) => v[3])).toEqual([0, 0])
})

it('a pattern lies on it as large as is said, and by itself as it always did', () => {
  const tileOf = (size?: 'small' | 'large') => {
    const { bake, drawn } = card()
    tilesOf(bake, 'dots', 'hearts')
    bake.dye(
      new BufferGeometry(),
      picture(),
      SIZE,
      DEF,
      dyeRules(DEF, {}, { t: { quality: 'patterned', color: '#ffffff', pattern: 'dots', ...(size ? { size } : {}) } }),
    )
    return (drawn[0]!.uniforms.uFinish as Vector4[])[DYE_CHANNELS.indexOf('t')]!.w
  }
  expect(tileOf()).toBe(0.3)
  expect(tileOf('small')).toBeLessThan(0.2)
  expect(tileOf('large')).toBeGreaterThan(0.5)
})
