/** The light of the water as everything in it shares it: the swell, the caustics, the daylight, the height of open water. */
import * as T from 'three'
import { afterEach, expect, it } from 'vitest'
import { GROUND_DECLS } from '../../../src/engine/render/ground/decls'
import { GROUND_SHORE } from '../../../src/engine/render/ground/wet'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { stylize } from '../../../src/engine/render/style'
import { createWaterMaterial } from '../../../src/engine/render/terrainMaterial'
import { WaterHeight } from '../../../src/engine/render/waterHeight'
import { advanceSwell, CAUSTIC_GLSL, SWELL_GLSL, waterDaylight } from '../../../src/engine/render/waterLight'
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'

const uniforms = createSceneUniforms()

/** What a test made that holds memory of the GPU: let go after it, passed or not. */
const made: Array<{ dispose(): void }> = []
const own = <M extends { dispose(): void }>(m: M) => (made.push(m), m)
afterEach(() => made.splice(0).forEach((m) => m.dispose()))

it('leaves water transparent over opaque fish', () => {
  const water = own(createWaterMaterial(uniforms))
  expect(water.transparent).toBe(true)
  expect(water.depthWrite).toBe(false)
  expect(water.depthTest).toBe(true)
})
it('shares the caustic field with the bed and rejects downward reflection rays', () => {
  expect(GROUND_DECLS).toContain(CAUSTIC_GLSL)
  const water = own(createWaterMaterial(uniforms))
  const shader = { ...T.ShaderLib.standard, uniforms: {} } as Parameters<T.Material['onBeforeCompile']>[0]
  water.onBeforeCompile(shader, {} as T.WebGLRenderer)
  expect(shader.fragmentShader).toContain('rayDir.y > 0.0 ? traceBank')
  expect(shader.fragmentShader).toContain('ice < 0.95 && foam < 0.95')
})

it('changes swell speed without jumping on gusts, pauses or wrapped phases', () => {
  const offset = new Float32Array([5.9, 6.1])
  const start = offset.slice()
  /** How far a layer has gone on from where it started, round the circle. */
  const gone = (now: Float32Array, i: number) => (now[i]! - start[i]! + 2 * Math.PI) % (2 * Math.PI)
  // a pause: nothing moves
  advanceSwell(offset, 0, 1.8)
  expect(offset).toEqual(start)
  // a second of a strong wind: both layers go on, each at its own pace, and the angles stay within a turn
  advanceSwell(offset, 1, 1.8)
  for (const i of [0, 1]) {
    expect(offset[i]).toBeGreaterThanOrEqual(0)
    expect(offset[i]).toBeLessThan(2 * Math.PI)
    expect(gone(offset, i)).toBeGreaterThan(0)
  }
  expect(gone(offset, 1)).toBeLessThan(gone(offset, 0))
  // the same second in 120 frames ends at the same place
  const other = start.slice()
  for (let i = 0; i < 120; i++) advanceSwell(other, 1 / 120, 1.8)
  expect(other[0]).toBeCloseTo(offset[0]!, 4)
  expect(other[1]).toBeCloseTo(offset[1]!, 4)
  // a calm second moves the swell too, and less; a gale no more than a strong wind
  const calm = start.slice()
  advanceSwell(calm, 1, 0)
  expect(gone(calm, 0)).toBeGreaterThan(0)
  expect(gone(calm, 0)).toBeLessThan(gone(offset, 0))
  const gale = start.slice()
  advanceSwell(gale, 1, 18)
  expect(gale[0]).toBeCloseTo(offset[0]!, 6)
})
it('shares swell position, daylight and weather between surface, bed and swimmers', () => {
  const water = own(createWaterMaterial(uniforms))
  const shader = { ...T.ShaderLib.standard, uniforms: {} } as Parameters<T.Material['onBeforeCompile']>[0]
  water.onBeforeCompile(shader, {} as T.WebGLRenderer)
  expect(shader.uniforms.uSwellOffset).toBe(uniforms.terrain.uSwellOffset)
  expect(shader.fragmentShader).toContain(SWELL_GLSL)
  expect(CAUSTIC_GLSL).toContain(SWELL_GLSL)
  expect(GROUND_SHORE).toContain('caustic(causticUV(vWPos.xz)')
  expect(GROUND_SHORE).toContain('causticSun()')
})

it('does not mistake an overcast midnight for daylight', () => {
  expect(waterDaylight(0)).toBe(0)
  expect(waterDaylight(23)).toBe(0)
  expect(waterDaylight(6)).toBe(0)
  expect(waterDaylight(7)).toBeGreaterThan(0)
  expect(waterDaylight(7)).toBeLessThan(1)
  expect(waterDaylight(12)).toBe(1)
  expect(waterDaylight(17)).toBeCloseTo(waterDaylight(7))
})

it('tracks only exposed water, including edits and same-size island regeneration', () => {
  const w = new VoxelWorld(),
    field = own(new WaterHeight()),
    liquid = new Uint8Array([0, 0, 1])
  w.reset(2, 1, 10)
  w.set(17, 3, 2, 2)
  w.set(17, 2, 2, 2)
  const tex = field.update(w, liquid)
  const index = 17 + 2 * w.sizeX
  expect(tex.image.data![index]).toBe(4)
  expect(tex.image.data![index - 1]).toBe(0)
  const rev = tex.version
  expect(field.update(w, liquid).version).toBe(rev)
  w.set(17, 4, 2, 1)
  expect(field.update(w, liquid).image.data![index]).toBe(0)
  w.set(17, 4, 2, 0)
  w.set(17, 3, 2, 0)
  expect(field.update(w, liquid).image.data![index]).toBe(3)
  w.reset(2, 1, 10)
  expect(field.update(w, liquid).image.data![index]).toBe(0)
  field.dispose()
  expect(field.texture).toBeNull()
})

it('uses the same caustic field on wet props and only below exposed water', () => {
  const mat = own(stylize(uniforms, new T.MeshLambertMaterial(), { weather: true }))
  const shader = { ...T.ShaderLib.lambert, uniforms: {} } as Parameters<T.Material['onBeforeCompile']>[0]
  mat.onBeforeCompile(shader, {} as T.WebGLRenderer)
  expect(shader.uniforms.uSwellOffset).toBe(uniforms.terrain.uSwellOffset)
  expect(shader.uniforms.uDaylight).toBe(uniforms.terrain.uDaylight)
  expect(shader.fragmentShader).toContain(CAUSTIC_GLSL)
  expect(shader.fragmentShader).toContain('texelFetch(uWaterHeight,cell,0)')
  expect(shader.fragmentShader).toContain('top>0.0 && depth>0.0')
})
