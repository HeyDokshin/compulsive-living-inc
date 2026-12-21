import { BoxGeometry, type InstancedMesh, MeshLambertMaterial, Scene, ShaderLib, type WebGLRenderer } from 'three'
import { describe, expect, it } from 'vitest'
import { advanceLod, transitionMaterial } from '../../../src/engine/render/lodTransition'
import { ModelBatches } from '../../../src/engine/render/Batches'
import { ModelSchema } from '../../../src/engine/types'
import type { ModelLibrary } from '../../../src/engine/models/ModelLibrary'
import { QUALITY_PRESETS } from '../../../src/engine/session/settings'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

const uniforms = createSceneUniforms()

describe('tree LOD transitions', () => {
  it('uses seconds, reverses continuously and snaps on cuts or re-entry', () => {
    for (const hz of [30, 60, 120]) {
      const s = advanceLod(undefined, 15, 18, 0, 0, 0.2)
      for (let i = 1; i <= hz / 10; i++) advanceLod(s, 19, 18, i, 1 / hz, 0.2)
      expect(s.blend).toBeCloseTo(0.5)
      advanceLod(s, 17, 18, hz / 10 + 1, 0.02, 0.2)
      expect(s.blend).toBeCloseTo(0.4)
      advanceLod(s, 19, 18, hz / 10 + 4, 0.02, 0.2)
      expect(s.blend).toBe(1)
      advanceLod(s, 3, 18, hz / 10 + 5, 0.02, 0.2)
      expect(s.blend).toBe(0)
      advanceLod(s, 19, 18, hz / 10 + 6, 0.02, 0)
      expect(s.blend).toBe(1)
    }
    for (const [level, preset] of Object.entries(QUALITY_PRESETS)) expect(preset['render.lodTransition']).toBe(level === 'ultra' ? 0.22 : 0)
  })
  it('shares the tilt and one proxy shadow across both draws, including after buffer growth', () => {
    const scene = new Scene(),
      rich = new BoxGeometry(1, 1, 1, 3, 3, 3),
      coarse = new BoxGeometry(),
      mat = new MeshLambertMaterial({ vertexColors: true })
    const mock: Pick<ModelLibrary, 'voxelGeometry'> = {
      voxelGeometry(_, __, cb) {
        cb(rich, 1, 'oak', mat, { geo: coarse, key: 'oak-lod' })
      },
    }
    const b = new ModelBatches(uniforms, scene, mock as ModelLibrary)
    const spec = ModelSchema.parse({ shape: 'voxel', ref: 'test:oak', instanced: true })
    function draw(t: number) {
      b.begin()
      for (let i = 0; i < 45; i++) b.place(spec, i, 2, 3, 0.4, { part: '', x: 0.25, z: -0.1 }, t >= 0.5, t)
      b.end()
      return scene.children.filter((x) => x.visible) as InstancedMesh[]
    }
    expect(draw(0)).toHaveLength(1)
    expect(scene.children).toHaveLength(2)
    const pair = draw(0.375)
    expect(pair).toHaveLength(2)
    const [a, c] = [pair[0]!, pair[1]!]
    expect(a.count).toBe(45)
    expect(a.castShadow).toBe(true)
    expect(c.castShadow).toBe(false)
    expect(a.instanceMatrix.array).toEqual(c.instanceMatrix.array)
    for (const i of [0, 31, 32, 44]) {
      expect(a.instanceColor!.getX(i)).toBe(0.375)
      expect(c.instanceColor!.getX(i)).toBe(0.375)
      expect(a.instanceColor!.getY(i)).toBe(0)
      expect(c.instanceColor!.getY(i)).toBe(1)
    }
    draw(0.375)
    const v = a.instanceColor!.version
    draw(0.375)
    expect(a.instanceColor!.version).toBe(v)
    const matrixVersion = a.instanceMatrix.version
    draw(0.65)
    expect(a.instanceColor!.version).toBeGreaterThan(v)
    expect(a.instanceMatrix.version).toBe(matrixVersion)
    const far = draw(1)
    expect(far).toHaveLength(1)
    expect(far[0]!.geometry).toBe(coarse)
    expect(far[0]!.castShadow).toBe(true)
    b.dispose()
    expect(scene.children).toHaveLength(0)
    mat.dispose()
    rich.dispose()
    coarse.dispose()
  })
  it('does not duplicate a part without a compatible shadow copy', () => {
    const scene = new Scene(),
      rich = new BoxGeometry(),
      coarse = new BoxGeometry(),
      mat = new MeshLambertMaterial()
    coarse.deleteAttribute('uv')
    const mock: Pick<ModelLibrary, 'voxelGeometry'> = {
      voxelGeometry(_, __, cb) {
        cb(rich, 1, 'detail', mat, { geo: coarse, key: 'proxy' })
      },
    }
    const batches = new ModelBatches(uniforms, scene, mock as ModelLibrary)
    batches.begin()
    batches.place(ModelSchema.parse({ shape: 'voxel', ref: 'test:detail' }), 0, 0, 0, 0, undefined, true, 0.5)
    batches.end()
    expect(scene.children.filter((x) => x.visible)).toHaveLength(1)
    expect(scene.children).toHaveLength(2)
    batches.dispose()
    rich.dispose()
    coarse.dispose()
    mat.dispose()
  })
  it('keeps masks on the temporary material only', () => {
    const mat = new MeshLambertMaterial({ vertexColors: true })
    const fade = transitionMaterial(mat)
    const shader = { ...ShaderLib.lambert, uniforms: {} } as Parameters<typeof mat.onBeforeCompile>[0]
    fade.onBeforeCompile(shader, {} as WebGLRenderer)
    expect(shader.fragmentShader.indexOf('lodSample')).toBeGreaterThan(shader.fragmentShader.indexOf('#include <lights_fragment_end>'))
    expect(shader.vertexShader).toContain('vLod = instanceColor.rg')
    expect(shader.vertexShader).toContain('vColor = vec4(1.0)')
    expect(fade.customProgramCacheKey()).not.toBe(mat.customProgramCacheKey())
    expect(fade.transparent).toBe(false)
    fade.dispose()
    mat.dispose()
  })
})
