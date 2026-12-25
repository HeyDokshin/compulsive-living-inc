import * as T from 'three'
import { afterEach, expect, it } from 'vitest'
import type { PluginApi } from '@sdk'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { stylize } from '../../../src/engine/render/style'
import { newPose } from '../../../src/plugins/fishing/pose'
import { bedShade, waterMarks, wakeStrength } from '../../../src/plugins/fishing/waterMarks'

const uniforms = createSceneUniforms()

/** The marks every test set up, to be let go after it, passed or not. */
const open: Array<() => void> = []
afterEach(() => open.splice(0).forEach((f) => f()))

function setup() {
  const group = new T.Group()
  const cleanup: (() => void)[] = []
  const api = {
    render: { three: T, stylize: <M extends T.Material>(m: M, o?: Parameters<typeof stylize>[2]) => stylize(uniforms, m, o) },
    onDispose: (f: () => void) => cleanup.push(f),
  } as unknown as PluginApi
  const fx = waterMarks(api, group)
  const [shade, wake] = group.children as [T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>, T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>]
  /** What the plugin does when it is unloaded (once: the second call finds nothing left). */
  const dispose = () => cleanup.splice(0).forEach((f) => f())
  open.push(dispose)
  return { fx, group, shade, wake, dispose }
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
  // (silt and bubbles are there from the start, so that what draws them is ready: but nothing stirred them)
  expect(group.children.slice(2).map((m) => m.visible)).toEqual([false, false])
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
  const { shade, wake } = setup()
  for (const mesh of [shade, wake]) {
    const shader = { ...T.ShaderLib.basic, uniforms: {} } as Parameters<T.Material['onBeforeCompile']>[0]
    mesh.material.onBeforeCompile(shader, {} as T.WebGLRenderer)
    expect(mesh.renderOrder).toBeLessThan(0)
    expect(mesh.material.depthWrite).toBe(false)
    expect(mesh.material.depthTest).toBe(true)
    expect(shader.fragmentShader).toContain('dot(vPatchUV,vPatchUV)')
    for (const k of ['uIce', 'uRain', 'uStars'] as const) expect(shader.uniforms[k]).toBe(uniforms.terrain[k])
  }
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
it('stirs nothing up for cruising, deep, blocked or stationary fish', () => {
  const { fx, group } = setup()
  const p = newPose('collection:koi', 0, 0)
  Object.assign(p, { x: 0.5, z: 0.7, y: 0.28, depth: 0.54 })
  fx.turn(p, 1, 0.3, 0, 1, 1, () => true)
  p.bend = 0.11
  fx.turn(p, 1, 0.3, 0, 0, 1, () => true)
  fx.turn(p, 1, 0.3, -2, 1, 1, () => true)
  fx.turn(p, 1, 0.3, 0, 1, 1, () => false)
  fx.frame(0.1)
  expect(group.children.slice(2).map((m) => m.visible)).toEqual([false, false])
})
