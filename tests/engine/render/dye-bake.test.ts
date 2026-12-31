/** Pictures dyed on the graphics card: what is drawn into what, what is left as it was, and what a lost card costs. */
import { BufferGeometry, SRGBColorSpace, Texture, type Color, type Mesh, type ShaderMaterial, type Vector4, type WebGLRenderTarget } from 'three'
import { expect, it, vi } from 'vitest'
import { DYE_CHANNELS, ModelDefSchema } from '../../../src/engine/models/defs'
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
function card(onCard: readonly Texture[] = []) {
  const canvas = new EventTarget()
  let target: WebGLRenderTarget | null = null
  const drawn: Array<{ into: WebGLRenderTarget | null; geometry: BufferGeometry; uniforms: Record<string, unknown>; corners: boolean }> = []
  const gl = {
    domElement: canvas,
    autoClear: false,
    info: { render: { calls: 7, triangles: 70 } },
    properties: { has: (t: Texture) => onCard.includes(t) },
    getRenderTarget: () => target,
    setRenderTarget: (t: WebGLRenderTarget | null) => void (target = t),
    getClearColor: (c: Color) => c.set('#123456'),
    getClearAlpha: () => 0.5,
    setClearColor: vi.fn(),
    render(scene: { children: Mesh<BufferGeometry, ShaderMaterial>[] }) {
      const [mesh, corners] = scene.children as [Mesh<BufferGeometry, ShaderMaterial>, Mesh]
      const uniforms = Object.fromEntries(Object.entries(mesh.material.uniforms).map(([k, u]) => [k, u.value as unknown]))
      drawn.push({ into: target, geometry: mesh.geometry, uniforms, corners: corners.visible })
      gl.info.render.calls++
    },
  }
  return { gl, canvas, drawn, target: () => target, bake: new DyeBake(gl as never) }
}
const picture = () => Object.assign(new Texture({ width: 1024, height: 512 } as never), { anisotropy: 4 })
const RULES = dyeRules(DEF, { s: '#ffffff' })

it('the body is drawn flat over its picture, then its edges run out into a picture of the same size with smaller copies', () => {
  const { bake, drawn, gl, target } = card()
  const [geometry, map] = [new BufferGeometry(), picture()]
  const { texture } = bake.dye(geometry, map, DEF, RULES)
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
  bake.dye(new BufferGeometry(), picture(), DEF, RULES)
  const { uCount, uPlace, uEyeFront } = drawn[0]!.uniforms as { uCount: number; uPlace: Vector4[]; uEyeFront: number }
  expect(uCount).toBe(3)
  expect(uPlace.slice(0, 3).map((p) => p.w)).toEqual([1, -1, -1])
  // (eyes painted in the picture stay)
  expect(uEyeFront).toBe(0.05)
})

it('a graphics card that lost its memory gets every picture there still is again', () => {
  const { bake, canvas, drawn } = card()
  const [stays, gone] = [bake.dye(new BufferGeometry(), picture(), DEF, RULES), bake.dye(new BufferGeometry(), picture(), DEF, RULES)]
  gone.dispose()
  drawn.length = 0
  canvas.dispatchEvent(new Event('webglcontextrestored'))
  expect(drawn).toHaveLength(2)
  expect(drawn[1]!.into!.texture).toBe(stays.texture)
  bake.dispose()
  canvas.dispatchEvent(new Event('webglcontextrestored'))
  expect(drawn).toHaveLength(2)
})

it('what the lost card had is let go of with it, not from the new one, and the file’s picture others are drawn with stays there', () => {
  const [shown, unused] = [picture(), picture()]
  const onCard = [shown]
  const { bake, canvas, drawn } = card(onCard)
  const freed: unknown[] = []
  const dyed = [shown, unused].map((map) => {
    map.addEventListener('dispose', () => void freed.push(map))
    const { texture, dispose } = bake.dye(new BufferGeometry(), map, DEF, RULES)
    texture.renderTarget!.addEventListener('dispose', () => void freed.push(texture))
    return { texture, dispose }
  })
  freed.length = drawn.length = 0
  canvas.dispatchEvent(new Event('webglcontextlost'))
  expect(freed).toEqual(dyed.map((d) => d.texture))
  // (three begins anew: it knows of nothing that is on the card, `shown` too)
  freed.length = onCard.length = 0
  canvas.dispatchEvent(new Event('webglcontextrestored'))
  expect(drawn.filter((_, i) => i % 2).map((d) => d.into!.texture)).toEqual(dyed.map((d) => d.texture))
  expect(freed).toEqual([unused])
  bake.dispose()
  canvas.dispatchEvent(new Event('webglcontextlost'))
  expect(freed).toEqual([unused])
})

it('the file’s own picture leaves the card again if nobody was drawn with it', () => {
  const [shown, unused] = [picture(), picture()]
  const { bake } = card([shown])
  const left: Texture[] = []
  for (const map of [shown, unused]) {
    map.addEventListener('dispose', () => void left.push(map))
    bake.dye(new BufferGeometry(), map, DEF, RULES)
  }
  expect(left).toEqual([unused])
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
    Object.assign(bake, { sheet: () => null })
    bake.dye(new BufferGeometry(), picture(), sewn, dyeRules(sewn, {}, clothing))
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
    Object.assign(bake, { sheet: () => null })
    bake.dye(
      new BufferGeometry(),
      picture(),
      DEF,
      dyeRules(DEF, {}, { t: { quality: 'patterned', color: '#ffffff', pattern: 'dots', ...(size ? { size } : {}) } }),
    )
    return (drawn[0]!.uniforms.uFinish as Vector4[])[DYE_CHANNELS.indexOf('t')]!.w
  }
  expect(tileOf()).toBe(0.3)
  expect(tileOf('small')).toBeLessThan(0.2)
  expect(tileOf('large')).toBeGreaterThan(0.5)
})
