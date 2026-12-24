import { afterEach, describe, expect, it } from 'vitest'
import * as T from 'three'
import { splitLine, liftCrossing, fishingLine } from '../../../src/plugins/fishing/lineWater'
import { catchSpray, stepDrop } from '../../../src/shared/catchSpray'
import { scaleColors, scaleSheen } from '../../../src/shared/scaleSheen'
import { portraitMaterial } from '../../../src/plugins/collection/portraitMaterial'
import { stylize } from '../../../src/engine/render/style'
import type { PluginApi } from '@sdk'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { repoJson5 } from '../../helpers/content'

const uniforms = createSceneUniforms()

/** What a test made that is to be let go after it, passed or not. */
const made: Array<{ dispose(): void }> = []
const own = <M extends { dispose(): void }>(m: M) => (made.push(m), m)
afterEach(() => made.splice(0).forEach((m) => m.dispose()))

const split = (p: number[], level: (x: number, z: number) => number) => {
  const pieces: Array<{ wet: boolean; a: number[]; b: number[] }> = []
  splitLine(new Float32Array(p), level, (wet, ax, ay, az, bx, by, bz) => pieces.push({ wet, a: [ax, ay, az], b: [bx, by, bz] }))
  return pieces
}
describe('fishing line', () => {
  it('splits the submerged part exactly at the exposed water plane', () => {
    const segments = split([0.25, 8, 0.5, 0.75, 6, 0.5], () => 7)
    expect(segments).toEqual([
      { wet: false, a: [0.25, 8, 0.5], b: [0.5, 7, 0.5] },
      { wet: true, a: [0.5, 7, 0.5], b: [0.75, 6, 0.5] },
    ])
  })
  it('honors dry land and different heights in both travel directions', () => {
    const level = (x: number) => (x === 0 ? -Infinity : x === 1 ? 8 : 6)
    const a = split([0.5, 7, 1.5, 2.5, 7, 1.5], level)
    expect(a.map((x) => x.wet)).toEqual([false, true, false])
    expect(a[0]!.b).toEqual([1, 7, 1.5])
    expect(a[1]!.b).toEqual([2, 7, 1.5])
    const b = split([2.5, 7, 1.5, 0.5, 7, 1.5], level)
    expect(b).toEqual([...a].reverse().map((x) => ({ wet: x.wet, a: x.b, b: x.a })))
    const corners = split([2, 7, 2, 0, 7, 0], () => 8)
    expect(corners).toEqual([
      { wet: true, a: [2, 7, 2], b: [1, 7, 1] },
      { wet: true, a: [1, 7, 1], b: [0, 7, 0] },
    ])
  })
  it('never drops the first or last segment on arbitrary diagonal column crossings', () => {
    for (let i = 0; i < 250; i++) {
      const a = [Math.fround(Math.sin(i * 0.53) * 8), Math.fround(5 + Math.cos(i) * 3), Math.fround(Math.cos(i * 0.21) * 8)]
      const b = [Math.fround(Math.cos(i * 0.71) * 8), Math.fround(5 + Math.sin(i) * 3), Math.fround(Math.sin(i * 0.12) * 8)]
      const parts = split([...a, ...b], (x, z) => ((x + z) % 3 === 0 ? -Infinity : 5 + (x % 2)))
      expect(parts.length).toBeGreaterThan(0)
      for (let j = 0; j < 3; j++) {
        expect(parts[0]!.a[j]).toBeCloseTo(a[j]!, 8)
        expect(parts.at(-1)!.b[j]).toBeCloseTo(b[j]!, 8)
        for (let k = 1; k < parts.length; k++) expect(parts[k]!.a[j]).toBeCloseTo(parts[k - 1]!.b[j]!, 8)
      }
    }
  })
  it('retains the endpoints, matches world curvature, and composites the wet part before water', () => {
    const onDispose: Array<() => void> = []
    const api = {
      render: { three: T, stylize: <M extends T.Material>(m: M, o?: Parameters<typeof stylize>[2]) => stylize(uniforms, m, o) },
      onDispose: (f: () => void) => onDispose.push(f),
    } as unknown as PluginApi
    const line = fishingLine(api, () => 1)
    line.update(new Float32Array([0, 2, 0, 0, 0, 0]))
    const [wet, dry] = line.group.children as T.LineSegments<T.BufferGeometry, T.LineBasicMaterial>[]
    expect(wet!.renderOrder).toBeLessThan(0)
    expect(dry!.renderOrder).toBeGreaterThan(0)
    expect(dry!.geometry.drawRange.count).toBe(2)
    expect(wet!.geometry.drawRange.count).toBe(2)
    const vertex = dry!.geometry.getAttribute('position')
    expect([vertex.getX(0), vertex.getY(0), vertex.getZ(0)]).toEqual([0, 2, 0])
    expect(wet!.geometry.getAttribute('position').getY(1)).toBe(0)
    const shader = { uniforms: {}, vertexShader: T.ShaderLib.basic.vertexShader, fragmentShader: T.ShaderLib.basic.fragmentShader } as Parameters<
      T.Material['onBeforeCompile']
    >[0]
    dry!.material.onBeforeCompile(shader, {} as T.WebGLRenderer)
    expect(shader.vertexShader).toContain('cw.y -= uCurve')
    line.update(new Float32Array([0, 2, 0, 0, 3, 0]))
    expect(wet!.visible).toBe(false)
    let disposed = 0
    wet!.geometry.addEventListener('dispose', () => disposed++)
    dry!.geometry.addEventListener('dispose', () => disposed++)
    onDispose.forEach((f) => f())
    expect(disposed).toBe(2)
  })
})
describe('lift and droplets', () => {
  it('detects the event between frames, with inherited velocity', () => {
    const a = { x: 1, y: 0.7, z: 2 },
      b = { x: 1.6, y: 1.3, z: 2.2 }
    const c = liftCrossing(a, b, 1, 0.2)!
    expect(c.at.x).toBeCloseTo(1.3)
    expect(c.at.y).toBe(1)
    expect(c.velocity.x).toBeCloseTo(3)
    expect(c.velocity.y).toBeCloseTo(3)
    expect(liftCrossing(b, a, 1, 0.2)).toBeNull()
    expect(liftCrossing(b, { ...b, y: 2 }, 1, 0.2)).toBeNull()
  })
  it('integrates gravity consistently at different FPS and stops at the water or ground', () => {
    const initial = { x: 0, y: 1, z: 0, vx: 0.7, vy: 1.6, vz: 0.2, age: 0, life: 1, size: 0.04 }
    const a = { ...initial },
      b = { ...initial }
    stepDrop(a, 0.2, 8.5)
    for (let i = 0; i < 12; i++) stepDrop(b, 1 / 60, 8.5)
    for (const key of ['x', 'y', 'z', 'vx', 'vy', 'vz'] as const) expect(a[key]).toBeCloseTo(b[key], 10)
    const group = new T.Group()
    const spray = own(catchSpray(T, group, () => 1))
    const mesh = group.children[0] as T.InstancedMesh
    spray.update(0.1)
    expect(mesh.count).toBe(0)
    spray.burst({ x: 0, y: 1, z: 0 }, { x: 1, y: 2, z: 0 }, 1)
    spray.update(1 / 60)
    expect(mesh.count).toBeGreaterThan(0)
    for (let i = 0; i < 60; i++) spray.update(1 / 60)
    expect(mesh.count).toBe(0)
    spray.burst({ x: 0, y: 1, z: 0 }, { x: 1, y: 2, z: 0 }, 1)
    spray.clear()
    spray.update(1 / 60)
    expect(mesh.count).toBe(0)
    spray.dispose()
    expect(group.children).toHaveLength(0)
  })
})
describe('scale sheen', () => {
  const palette = { b: '#f9f0df', s: '#cd3014', w: '#fffacb', A: '#fffacb', e: '#442211', B: '#171727', f: '#eda888' }
  it('includes scale and spot colors, excludes fins, eyes, and common scaleless species', () => {
    expect(scaleColors('collection:koi', palette)).toEqual(['#f9f0df', '#cd3014'])
    for (const id of ['squid', 'octopus', 'ray', 'river_lamprey']) expect(scaleColors('collection:' + id, palette)).toEqual([])
  })
  it('uses the actual koi palette in the portrait, while squid and octopus remain matte', () => {
    const definitions = repoJson5<{ id: string; style: string; palette: Record<string, string> }[]>('content/collection/models.json5')
    // the koi as drawn: `s` its red spots, `B` the pupil of its eye
    const koiPaint = definitions.find((d) => d.id === 'collection:koi')!.palette
    const api = { registry: () => ({ get: (id: string) => definitions.find((d) => d.id === id) }), render: { three: T } } as unknown as PluginApi
    const koi = portraitMaterial(api, 'collection:koi')
    const carp = portraitMaterial(api, 'collection:carp')
    made.push(koi.mat, carp.mat)
    expect(koi.mat.customProgramCacheKey()).toBe(carp.mat.customProgramCacheKey())
    expect(koi.wet).not.toBe(carp.wet)
    const compile = (m: T.Material) => {
      const shader = { uniforms: {}, vertexShader: T.ShaderLib.lambert.vertexShader, fragmentShader: T.ShaderLib.lambert.fragmentShader } as Parameters<
        T.Material['onBeforeCompile']
      >[0]
      m.onBeforeCompile(shader, {} as T.WebGLRenderer)
      return shader
    }
    const shader = compile(koi.mat)
    expect(shader.uniforms.scalePalette!.value).toContainEqual(new T.Color(koiPaint.s))
    expect(shader.uniforms.scalePalette!.value).not.toContainEqual(new T.Color(koiPaint.B))
    expect(shader.uniforms.scaleWet).toBe(koi.wet)
    for (const id of ['collection:squid', 'collection:octopus']) {
      const portrait = portraitMaterial(api, id)
      made.push(portrait.mat)
      const shader = compile(portrait.mat)
      expect(shader.uniforms.scalePalette).toBeUndefined()
      expect(shader.vertexShader).toContain(id.endsWith('squid') ? 'transformed.yz +=' : 'transformed.xz *=')
    }
  })
  it('keeps the shared mask in linear RGB and changes only the outgoing light', () => {
    const wet = { value: 0.8 }
    const shader = { uniforms: {}, vertexShader: T.ShaderLib.lambert.vertexShader, fragmentShader: T.ShaderLib.lambert.fragmentShader } as Parameters<
      T.Material['onBeforeCompile']
    >[0]
    scaleSheen(T, 'collection:koi', palette, wet)!(shader)
    expect(shader.uniforms.scaleWet).toBe(wet)
    expect(shader.uniforms.scalePalette!.value[0]).toEqual(new T.Color(palette.b))
    expect(shader.vertexShader).toContain('color.rgb - scalePalette[i]')
    expect(shader.fragmentShader).toContain('outgoingLight += scaleLight')
    expect(shader.fragmentShader).toContain('* vScaleSkin * scaleWet')
    expect(shader.vertexShader).not.toContain('transformed +=')
  })
})
