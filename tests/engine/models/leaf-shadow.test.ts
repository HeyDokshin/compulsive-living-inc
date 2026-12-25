import { describe, expect, it } from 'vitest'
import { BufferAttribute, BufferGeometry, ShaderLib, SphereGeometry, type WebGLProgramParametersWithUniforms } from 'three'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { leafCards, leafMaterial, leafShadow } from '../../../src/engine/models/leafMaterial'
import { weathered } from '../../../src/engine/render/surfaceWeather'

const model = { geometry: new BufferGeometry() } as Parameters<typeof leafMaterial>[1]
const spec = { file: 'trees.glb', node: 'oak', leaf: 1, bright: 1 } as Parameters<typeof leafMaterial>[2]
const crown = (fill: number) => leafMaterial(createSceneUniforms(), model, spec, { l: '#88aa44', tint: 0.3, fill })

describe('the shadow of a crown', () => {
  it('a full crown casts the plain shadow', () => {
    expect(leafShadow(crown(1))).toBeUndefined()
  })
  it('a thinned crown casts a shadow with the same clumps gone', () => {
    const shadow = leafShadow(crown(0.3))!
    expect(shadow).toBeDefined()
    const shader = {
      uniforms: {},
      vertexShader: ShaderLib.depth.vertexShader,
      fragmentShader: ShaderLib.depth.fragmentShader,
    } as unknown as WebGLProgramParametersWithUniforms
    shadow.onBeforeCompile(shader, undefined as never)
    expect(shader.fragmentShader).toContain('discard')
    expect(shader.vertexShader).toContain('vLeafAt = position')
    expect(shader.vertexShader).toContain('vCrown = crown')
    expect((shader.uniforms as Record<string, { value: number }>).uLeafFill!.value).toBe(0.3)
  })
  it('cuts whole soft clumps out of the crown, told by its shape and not by the hue of a pixel: no rings of dark lines left', () => {
    const shader = {
      uniforms: {},
      vertexShader: ShaderLib.lambert.vertexShader,
      fragmentShader: ShaderLib.lambert.fragmentShader,
    } as unknown as WebGLProgramParametersWithUniforms
    crown(0.3).onBeforeCompile(shader, undefined as never)
    expect(shader.fragmentShader).toContain('vCrown.x > 0.5 && leafClump(vLeafAt) > leafKeep(uLeafFill)')
    expect(shader.fragmentShader).not.toContain('floor(vLeafAt')
  })
})

describe('moss on a trunk', () => {
  it('grows low on the side the midday sun misses, by the scene-wide noon and amount', () => {
    const uniforms = createSceneUniforms()
    const m = leafMaterial(uniforms, model, spec, { l: '#88aa44', tint: 0.3, fill: 1 })
    const shader = {
      uniforms: {},
      vertexShader: ShaderLib.lambert.vertexShader,
      fragmentShader: ShaderLib.lambert.fragmentShader,
    } as unknown as WebGLProgramParametersWithUniforms
    m.onBeforeCompile(shader, undefined as never)
    const u = shader.uniforms as Record<string, unknown>
    expect(u.uNoon).toBe(uniforms.style.uNoon)
    expect(u.uTrunkMoss).toBe(uniforms.style.uTrunkMoss)
    expect(shader.vertexShader).toContain('vMossSide')
    expect(shader.fragmentShader).toContain('uTrunkMoss')
  })
})

describe('single leaves close up', () => {
  const leafy = { ...spec, leaves: { count: 100, size: 1, width: 0.6, stand: 0.4, droop: 0.5 } }
  const ball = () => {
    const g = new SphereGeometry(4, 12, 8)
    g.setAttribute('crown', new BufferAttribute(new Uint8Array(g.getAttribute('position').count * 4).fill(255), 4, true))
    return g
  }

  it('are grown once for a crown, and freed with it', () => {
    const m = leafMaterial(createSceneUniforms(), model, leafy, { l: '#88aa44', tint: 0.3, fill: 1 })
    const geo = ball()
    const cards = leafCards(m, geo)!
    expect(leafCards(m, geo)!.geometry).toBe(cards.geometry)
    let freed = 0
    cards.geometry.addEventListener('dispose', () => freed++)
    geo.dispose()
    expect(freed).toBe(1)
  })
  it('know in a copy of their material (its twin in the weather) that they are leaves', () => {
    const m = leafCards(leafMaterial(createSceneUniforms(), model, leafy, { l: '#88aa44', tint: 0.3, fill: 1 }), ball())!.material
    const twin = weathered(createSceneUniforms(), m)
    const shader = { uniforms: {}, vertexShader: ShaderLib.lambert.vertexShader, fragmentShader: ShaderLib.lambert.fragmentShader }
    twin.onBeforeCompile(shader as unknown as WebGLProgramParametersWithUniforms, undefined as never)
    expect(shader.vertexShader).toContain('#define LEAF_CARDS')
    expect(shader.fragmentShader).toContain('#define LEAF_CARDS')
  })
  it('a tree without them, or a crown whose leaves are not told from its bark, has none', () => {
    expect(leafCards(crown(1), ball())).toBeUndefined()
    const m = leafMaterial(createSceneUniforms(), model, leafy, { l: '#88aa44', tint: 0.3, fill: 1 })
    expect(leafCards(m, new SphereGeometry(4, 12, 8))).toBeUndefined()
  })
})
