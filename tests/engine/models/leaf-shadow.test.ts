import { describe, expect, it } from 'vitest'
import { BufferGeometry, ShaderLib, Texture, type MeshDepthMaterial, type WebGLProgramParametersWithUniforms } from 'three'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { leafMaterial, leafShadow } from '../../../src/engine/models/MeshLibrary'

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
    expect((shader.uniforms as Record<string, { value: number }>).uLeafFill!.value).toBe(0.3)
  })
  it("reads what is a leaf off the tree's picture, as the crown does: without it nothing is cut out of the shadow", () => {
    const map = new Texture()
    const drawn = leafMaterial(createSceneUniforms(), { ...model, map }, spec, { l: '#88aa44', tint: 0.3, fill: 0.3 })
    expect((leafShadow(drawn) as MeshDepthMaterial).map).toBe(map)
  })
  it('cuts whole soft clumps out of a crown, by the picture seen from afar: no cubes, no rings of dark lines left', () => {
    const shader = {
      uniforms: {},
      vertexShader: ShaderLib.lambert.vertexShader,
      fragmentShader: ShaderLib.lambert.fragmentShader,
    } as unknown as WebGLProgramParametersWithUniforms
    crown(0.3).onBeforeCompile(shader, undefined as never)
    expect(shader.fragmentShader).toContain('leafClump(vLeafAt) > leafKeep(uLeafFill)')
    expect(shader.fragmentShader).toContain('texture2D(map, vMapUv, LEAF_CLUMP_BIAS)')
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
