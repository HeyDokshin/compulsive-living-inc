/** A wall that goes from before the player: its own copy of the look, given back whole. */
import { BoxGeometry, Group, Mesh, MeshLambertMaterial, type WebGLProgramParametersWithUniforms } from 'three'
import { expect, it } from 'vitest'
import { dissolve, endDissolve, readyToDissolve } from '../../../src/engine/render/dissolve'

const wall = () => {
  const material = new MeshLambertMaterial()
  material.onBeforeCompile = (shader) => void (shader.fragmentShader += '// ours')
  material.customProgramCacheKey = () => 'ours'
  const thing = new Group().add(new Mesh(new BoxGeometry(), material), new Mesh(new BoxGeometry(), material))
  return { thing, material, meshes: thing.children as Mesh[] }
}

it('a thing goes in holes of its own, keeps its look, and is whole again after', () => {
  const { thing, material, meshes } = wall()
  dissolve(thing, 1)
  expect(meshes[0]!.material).toBe(material)
  dissolve(thing, 0.4)
  const copy = meshes[0]!.material as MeshLambertMaterial
  expect(copy).not.toBe(material)
  expect(meshes[1]!.material).toBe(copy)
  expect(copy.customProgramCacheKey()).toBe('ours|dissolve')
  const shader = { uniforms: {}, vertexShader: '', fragmentShader: '#include <opaque_fragment>' } as unknown as WebGLProgramParametersWithUniforms
  copy.onBeforeCompile(shader, null as never)
  expect(shader.fragmentShader).toContain('// ours')
  expect(shader.fragmentShader.indexOf('discard')).toBeLessThan(shader.fragmentShader.indexOf('#include <opaque_fragment>'))
  expect(shader.uniforms.uShare!.value).toBe(0.4)
  dissolve(thing, 0)
  expect(thing.visible).toBe(false)
  expect(shader.uniforms.uShare!.value).toBe(0)
  dissolve(thing, 1)
  expect(thing.visible).toBe(true)
  expect(meshes.map((m) => m.material)).toEqual([material, material])
})

it('takes what came into it later, and frees its copies', () => {
  const { thing, material } = wall()
  dissolve(thing, 0.5)
  const late = new Mesh(new BoxGeometry(), material)
  thing.add(late)
  dissolve(thing, 0.6)
  expect(late.material).not.toBe(material)
  let freed = 0
  late.material.addEventListener('dispose', () => freed++)
  endDissolve(thing)
  expect(freed).toBe(1)
})

it('is made ready as it will look, and stays whole meanwhile; the same copies are used then', () => {
  const { thing, material, meshes } = wall()
  let made: unknown
  void readyToDissolve(thing, async (o) => void (made = (o.children[0] as Mesh).material))
  expect((made as MeshLambertMaterial).customProgramCacheKey()).toBe('ours|dissolve')
  expect(meshes[0]!.material).toBe(material)
  dissolve(thing, 0.5)
  expect(meshes[0]!.material).toBe(made)
})
