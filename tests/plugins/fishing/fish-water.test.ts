import { WaterHeight } from '../../../src/engine/render/waterHeight'
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'
import * as T from 'three'
import { expect, it } from 'vitest'
import type { PluginApi } from '@sdk'
import { newPose } from '../../../src/plugins/fishing/pose'
import { bedShade, waterMarks, wakeStrength } from '../../../src/plugins/fishing/waterMarks'
import { stylize } from '../../../src/engine/render/style'
import { createWaterMaterial } from '../../../src/engine/render/terrainMaterial'
import { GROUND_SHORE } from '../../../src/engine/render/ground/wet'
import { GROUND_DECLS } from '../../../src/engine/render/ground/decls'
import { waterDaylight, advanceSwell, SWELL_GLSL, CAUSTIC_GLSL } from '../../../src/engine/render/waterLight'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

const uniforms = createSceneUniforms()

function setup() {
  const group = new T.Group()
  const cleanup: (() => void)[] = []
  const api = {
    render: { three: T, stylize: <M extends T.Material>(m: M, o?: Parameters<typeof stylize>[2]) => stylize(uniforms, m, o) },
    onDispose: (f: () => void) => cleanup.push(f),
  } as unknown as PluginApi
  const fx = waterMarks(api, group)
  const [shade, wake] = group.children as [T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>, T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>]
  return { fx, group, shade, wake, dispose: () => cleanup.forEach((f) => f()) }
}
it('suppresses deep wakes, cruising ripples and shadow under a distant or occluded bed', () => {
  expect(wakeStrength(0.1, 0.45, 1)).toBe(0)
  expect(wakeStrength(0.45, 3, 1)).toBe(0)
  expect(wakeStrength(0.1, 2, 1)).toBe(1)
  expect(wakeStrength(0.1, 2, 0)).toBe(0)
  expect(bedShade(0.1, 1)).toBeGreaterThan(bedShade(0.4, 1))
  expect(bedShade(0.8, 1)).toBe(0)
  expect(bedShade(-0.01, 1)).toBe(0)
})
it('batches forty contact patches and a bounded wake pool, with upward faces and no stale marks', () => {
  const { fx, group, shade, wake, dispose } = setup()
  const p = newPose('collection:koi', 0, Math.PI / 3)
  p.y = 0.4
  fx.frame(0)
  for (let i = 0; i < 40; i++) {
    p.x = i
    fx.shadow(p, 1, 0.3, 0, 1)
    fx.burst(p, 1, 0.82, 1)
  }
  expect(group.children).toHaveLength(2)
  expect(shade.geometry.drawRange.count).toBe(6 * 40)
  const a = shade.geometry.getAttribute('position')
  const v = (i: number) => new T.Vector3().fromBufferAttribute(a, i)
  expect(new T.Triangle(v(0), v(1), v(2)).getNormal(new T.Vector3()).y).toBeCloseTo(1)
  fx.frame(0.1)
  expect(wake.geometry.drawRange.count).toBe(24 * 12)
  expect(shade.visible).toBe(false)
  fx.frame(0.3)
  expect(wake.visible).toBe(false)
  fx.burst(p, 1, 0.82, 1)
  fx.clear()
  fx.frame(0.01)
  expect(wake.visible).toBe(false)
  dispose()
  expect(group.children).toHaveLength(0)
})
it('keeps marks below water and binds live rain, night and ice uniforms', () => {
  const { shade, wake, dispose } = setup()
  for (const mesh of [shade, wake]) {
    const shader = { ...T.ShaderLib.basic, uniforms: {} } as Parameters<T.Material['onBeforeCompile']>[0]
    mesh.material.onBeforeCompile(shader, {} as T.WebGLRenderer)
    expect(mesh.renderOrder).toBeLessThan(0)
    expect(mesh.material.depthWrite).toBe(false)
    expect(mesh.material.depthTest).toBe(true)
    expect(shader.fragmentShader).toContain('dot(vPatchUV,vPatchUV)')
    for (const k of ['uIce', 'uRain', 'uStars'] as const) expect(shader.uniforms[k]).toBe(uniforms.terrain[k])
  }
  dispose()
})
it('shares the caustic field with the bed and rejects downward reflection rays', () => {
  expect(GROUND_DECLS).toContain(CAUSTIC_GLSL)
  const water = createWaterMaterial(uniforms)
  const shader = { ...T.ShaderLib.standard, uniforms: {} } as Parameters<T.Material['onBeforeCompile']>[0]
  water.onBeforeCompile(shader, {} as T.WebGLRenderer)
  expect(shader.fragmentShader).toContain('rayDir.y > 0.0 ? traceBank')
  expect(shader.fragmentShader).toContain('ice < 0.95 && foam < 0.95')
  water.dispose()
})

it('changes swell speed without jumping on gusts, pauses or wrapped phases', () => {
  const offset = new Float32Array([5.9, 6.1])
  const start = offset.slice()
  advanceSwell(offset, 0, 1.8)
  expect(offset).toEqual(start)
  advanceSwell(offset, 1, 1.8)
  for (const i of [0, 1]) {
    expect(offset[i]).toBeLessThan(2 * Math.PI)
    expect(Math.cos(offset[i]!)).toBeCloseTo(Math.cos(start[i]! + 1.28 * [0.96, 0.63][i]!), 5)
  }
  const other = start.slice()
  for (let i = 0; i < 120; i++) advanceSwell(other, 1 / 120, 1.8)
  expect(other[0]).toBeCloseTo(offset[0]!, 4)
  expect(other[1]).toBeCloseTo(offset[1]!, 4)
})
it('shares swell position, daylight and weather between surface, bed and swimmers', () => {
  const water = createWaterMaterial(uniforms)
  const shader = { ...T.ShaderLib.standard, uniforms: {} } as Parameters<T.Material['onBeforeCompile']>[0]
  water.onBeforeCompile(shader, {} as T.WebGLRenderer)
  expect(shader.uniforms.uSwellOffset).toBe(uniforms.terrain.uSwellOffset)
  expect(shader.fragmentShader).toContain(SWELL_GLSL)
  expect(CAUSTIC_GLSL).toContain(SWELL_GLSL)
  expect(GROUND_SHORE).toContain('caustic(causticUV(vWPos.xz)')
  expect(GROUND_SHORE).toContain('causticSun()')
  water.dispose()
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
it('stirs silt on a hard shallow turn, keeps bubbles submerged and clears on obstruction', () => {
  const { fx, group, dispose } = setup()
  const p = newPose('collection:koi', 0, 0)
  Object.assign(p, { x: 0.5, z: 0.7, y: 0.28, depth: 0.54, bend: 0.09 })
  let blocked = false
  const turn = () => fx.turn(p, 1, 0.3, 0, 1, 1, () => !blocked)
  turn()
  turn()
  fx.frame(0.2)
  expect(group.children).toHaveLength(4)
  const silt = group.children[2] as T.Mesh<T.BufferGeometry, T.Material>,
    bubbles = group.children[3] as T.Mesh<T.BufferGeometry, T.Material>
  expect(silt.geometry.drawRange.count).toBe(6)
  expect(bubbles.geometry.drawRange.count).toBe(12)
  expect(silt.material.customProgramCacheKey()).not.toBe(bubbles.material.customProgramCacheKey())
  for (const mesh of [silt, bubbles]) {
    const shader = { ...T.ShaderLib.basic, uniforms: {} } as Parameters<T.Material['onBeforeCompile']>[0]
    mesh.material.onBeforeCompile(shader, {} as T.WebGLRenderer)
    expect(shader.fragmentShader).toContain(mesh === bubbles ? 'float glint' : 'float eddy')
    expect(shader.uniforms.uIce).toBe(uniforms.terrain.uIce)
    expect(mesh.renderOrder).toBeLessThan(0)
  }
  const pos = bubbles.geometry.getAttribute('position')
  const first = pos.getY(0)
  fx.frame(0.16)
  expect(pos.getY(0)).toBeGreaterThan(first)
  for (let i = 0; i < 8; i++) {
    expect(pos.getY(i)).toBeLessThan(0.82)
    expect(pos.getY(i)).toBeGreaterThan(0)
    expect(pos.getZ(i)).toBeGreaterThan(0)
    expect(pos.getZ(i)).toBeLessThan(1)
  }
  blocked = true
  fx.frame(0.01)
  expect(bubbles.visible || silt.visible).toBe(false)
  blocked = false
  fx.frame(0.3)
  turn()
  fx.frame(0.9)
  expect(bubbles.visible || silt.visible).toBe(false)
  turn()
  fx.clear()
  fx.frame(0.1)
  expect(bubbles.visible || silt.visible).toBe(false)
  dispose()
  expect(group.children).toHaveLength(0)
})
it('skips particle buffers for cruising, deep, blocked or stationary fish', () => {
  const { fx, group, dispose } = setup()
  const p = newPose('collection:koi', 0, 0)
  Object.assign(p, { x: 0.5, z: 0.7, y: 0.28, depth: 0.54 })
  fx.turn(p, 1, 0.3, 0, 1, 1, () => true)
  p.bend = 0.11
  fx.turn(p, 1, 0.3, 0, 0, 1, () => true)
  fx.turn(p, 1, 0.3, -2, 1, 1, () => true)
  fx.turn(p, 1, 0.3, 0, 1, 1, () => false)
  fx.frame(0.1)
  expect(group.children).toHaveLength(2)
  dispose()
})

it('tracks only exposed water, including edits and same-size island regeneration', () => {
  const w = new VoxelWorld(),
    field = new WaterHeight(),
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
  const mat = stylize(uniforms, new T.MeshLambertMaterial(), { weather: true })
  const shader = { ...T.ShaderLib.lambert, uniforms: {} } as Parameters<T.Material['onBeforeCompile']>[0]
  mat.onBeforeCompile(shader, {} as T.WebGLRenderer)
  expect(shader.uniforms.uSwellOffset).toBe(uniforms.terrain.uSwellOffset)
  expect(shader.uniforms.uDaylight).toBe(uniforms.terrain.uDaylight)
  expect(shader.fragmentShader).toContain(CAUSTIC_GLSL)
  expect(shader.fragmentShader).toContain('texelFetch(uWaterHeight,cell,0)')
  expect(shader.fragmentShader).toContain('top>0.0 && depth>0.0')
  mat.dispose()
})
