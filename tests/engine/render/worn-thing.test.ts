/** A scarf on a skinned character: in the same snow and rain as its wearer, and lit at the edge as they are. */
import { BoxGeometry, Group, Mesh, MeshLambertMaterial, Object3D, Quaternion, ShaderLib, UniformsUtils, Vector2, type Material } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { ModelDefSchema } from '../../../src/engine/models/defs'
import { SkinnedLibrary } from '../../../src/engine/models/SkinnedLibrary'
import { LAYS } from '../../../src/engine/models/skinnedTypes'
import { Registry } from '../../../src/engine/registry/Registry'
import { createCharacterMaterial } from '../../../src/engine/render/characterMaterial'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { createSkinFace } from '../../../src/engine/render/skinFace'
import { wornThing } from '../../../src/engine/render/wornThing'
import { stylize } from '../../../src/engine/render/style'
import { noPictures } from '../../helpers/models'

const compile = (m: Material) => {
  const { vertexShader, fragmentShader, uniforms } = ShaderLib.lambert
  const shader = { vertexShader, fragmentShader, uniforms: UniformsUtils.clone(uniforms) as Record<string, { value: unknown }> }
  m.onBeforeCompile(shader as never, {} as never)
  return shader
}

describe('the material of a scarf put on', () => {
  const uniforms = createSceneUniforms()
  const base = createCharacterMaterial(uniforms)
  const worn = { value: new Vector2() }
  const shader = compile(wornThing(uniforms, base, worn))
  const at = (s: string) => shader.fragmentShader.indexOf(s)

  it("has its wearer's own snow and water on it, after its relief and before its light", () => {
    expect(shader.uniforms.uWorn).toBe(worn)
    expect(shader.uniforms.uThingSnowColor).toBe(uniforms.weather.uThingSnowColor)
    const wet = at('diffuseColor.rgb *= 1.0 - 0.25 * uWorn.y;')
    expect(wet).toBeGreaterThan(at('#include <normal_fragment_maps>'))
    expect(at('wornTorn(vWornAt, wornLies(nonPerturbedNormal))')).toBeGreaterThan(wet)
    expect(at('vec3 sunDir')).toBeGreaterThan(at('wornTorn(vWornAt, wornLies(nonPerturbedNormal))'))
  })

  it("has its edge lit by the sun, a room's lamps and the island's, held down as its wearer's", () => {
    for (const knob of ['uRimSun', 'uRimLamp'] as const) expect(shader.uniforms[knob]).toBe(uniforms.plush[knob])
    const edge = at('outgoingLight += rim * skinEdgeKept(')
    expect(edge).toBeGreaterThan(at('#include <lights_fragment_end>'))
    expect(edge).toBeLessThan(at('#include <opaque_fragment>'))
    for (const s of ['getPointLightInfo( pointLights[ i ], geometryPosition, lampHere )', 'lampsEdge += uLampColor[i]']) {
      expect(at(s), s).toBeGreaterThan(at('vec3 lampsFull = vec3(0.0), lampsEdge'))
      expect(at(s), s).toBeLessThan(edge)
    }
    // (everything declared once)
    for (const s of ['uniform float uRim;', 'uniform vec2 uWorn;', 'uRimSun, uRimLamp;', 'float sheenFuzz('])
      expect(shader.fragmentShader.split(s), s).toHaveLength(2)
  })

  it('names no knob it does not declare: else the thing is not drawn at all', () => {
    const { fragmentShader } = shader
    const declared = new Set(
      [...fragmentShader.matchAll(/^\s*uniform (?:(?:low|medium|high)p )?\w+ ([^;]+);/gm)].flatMap((m) =>
        m[1]!.split(',').map((name) => name.trim().replace(/\[.*/, '')),
      ),
    )
    const used = new Set([...fragmentShader.replace(/\/\/.*/g, '').matchAll(/\bu[A-Z]\w*/g)].map((m) => m[0]))
    expect([...used].filter((name) => !declared.has(name))).toEqual([])
  })

  it('leaves the scarf of whoever has none on as it was, and is one program for all who wear one', () => {
    expect(compile(base).fragmentShader).not.toContain('uWorn')
    const [a, b] = [wornThing(uniforms, base, worn), wornThing(uniforms, base, { value: new Vector2() })]
    expect(a.customProgramCacheKey()).toBe(b.customProgramCacheKey())
    expect(a.customProgramCacheKey()).not.toBe(base.customProgramCacheKey())
  })

  it('a thing that knows no sun of its own is snowed on all the same', () => {
    const plain = compile(wornThing(uniforms, stylize(uniforms, new MeshLambertMaterial()), worn)).fragmentShader
    expect(plain).toContain('wornTorn(vWornAt')
    expect(plain).not.toContain('skinEdgeKept(')
  })
})

describe('a scarf on someone', () => {
  it('takes their weather, also when its model comes after the body, and goes with them', async () => {
    const uniforms = createSceneUniforms()
    const models = new Registry('models', ModelDefSchema)
    models.register(
      { id: 't:cat', url: 'x.glb', skinned: { height: 1, clips: {}, attachment: [{ slot: 'wrap', bone: 'neck', at: [0, 1, 0], scale: [1, 1, 1] }] } } as never,
      't',
    )
    const library = new SkinnedLibrary(uniforms, models)
    const load = async () => {
      const scene = new Group().add(Object.assign(new Object3D(), { name: 'neck' }))
      const lays = Object.fromEntries(LAYS.map((name) => [name, []]))
      const face = () => createSkinFace(models.get('t:cat')!.skinned!)
      return {
        ...{ scene, pictures: noPictures(), scale: 1, sole: 0, clips: new Map(), roles: {}, hits: {}, grip: new Quaternion(), lays, soft: [], idleRise: 0 },
        face,
      }
    }
    Object.assign(library, { load })
    const shared = createCharacterMaterial(uniforms)
    const scarf = new Group()
    const [early, late] = [new Mesh(new BoxGeometry(), shared), new Mesh(new BoxGeometry(), shared)]
    scarf.add(early)
    const view = library.create('t:cat', { part: () => scarf })
    await new Promise((done) => setTimeout(done))
    scarf.add(new Group().add(late))
    for (const mesh of [early, late]) {
      expect(mesh.material).not.toBe(shared)
      expect((compile(mesh.material).uniforms.uWorn as { value: Vector2 }).value).toBe(view.userData.worn)
    }
    const gone = vi.fn()
    for (const mesh of [early, late]) mesh.material.addEventListener('dispose', gone)
    shared.addEventListener('dispose', () => gone('shared'))
    view.userData.skinned.dispose()
    expect(gone).toHaveBeenCalledTimes(2)
    expect(gone).not.toHaveBeenCalledWith('shared')
  })
})
