import { BoxGeometry, type InstancedMesh, MeshLambertMaterial, Scene, ShaderLib, type WebGLRenderer } from 'three'
import { describe, expect, it } from 'vitest'
import { advanceLod, transitionMaterial } from '../../../src/engine/render/lodTransition'
import { ModelBatches } from '../../../src/engine/render/Batches'
import { ModelSchema } from '../../../src/engine/types'
import type { ModelLibrary } from '../../../src/engine/models/ModelLibrary'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { Shown } from '../../../src/engine/render/shownIn'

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
  })
  it('shares the tilt and one proxy shadow across both draws, including after buffer growth', () => {
    const uniforms = createSceneUniforms()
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
      const shades = scene.children.filter((x) => x.visible && x.layers.mask === Shown.Shadow) as InstancedMesh[]
      expect(shades).toHaveLength(1)
      expect([shades[0]!.geometry, shades[0]!.castShadow, shades[0]!.count]).toEqual([coarse, true, 45])
      return scene.children.filter((x) => x.visible && x.layers.mask !== Shown.Shadow) as InstancedMesh[]
    }
    expect(draw(0)).toHaveLength(1)
    expect(scene.children).toHaveLength(3)
    const pair = draw(0.375)
    expect(pair).toHaveLength(2)
    const [a, c] = [pair[0]!, pair[1]!]
    expect(a.count).toBe(45)
    expect([a.castShadow, c.castShadow]).toEqual([false, false])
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
    b.dispose()
    expect(scene.children).toHaveLength(0)
    mat.dispose()
    rich.dispose()
    coarse.dispose()
  })
  it('draws a flat picture without a shadow, and without fading its copies into each other', () => {
    const uniforms = createSceneUniforms()
    const scene = new Scene(),
      card = new BoxGeometry(),
      coarse = new BoxGeometry(),
      mat = new MeshLambertMaterial()
    card.userData.map = {}
    const mock: Pick<ModelLibrary, 'voxelGeometry'> = {
      voxelGeometry(_, __, cb) {
        cb(card, 1, 'detail', mat, { geo: coarse, key: 'proxy' })
      },
    }
    const batches = new ModelBatches(uniforms, scene, mock as ModelLibrary)
    batches.begin()
    batches.place(ModelSchema.parse({ shape: 'voxel', ref: 'test:detail' }), 0, 0, 0, 0, undefined, true, 0.5)
    batches.end()
    expect(scene.children.filter((x) => x.visible)).toHaveLength(1)
    expect(scene.children.filter((x) => x.castShadow)).toHaveLength(0)
    batches.dispose()
    card.dispose()
    coarse.dispose()
    mat.dispose()
  })
  it('draws what is out of the picture for its shadow alone, and what casts none into it in the picture alone', () => {
    const scene = new Scene()
    const geo = new BoxGeometry(2, 2, 2).translate(0, 1, 0)
    const mat = new MeshLambertMaterial()
    const mock: Pick<ModelLibrary, 'voxelGeometry'> = {
      voxelGeometry(_, __, cb) {
        cb(geo, 0.5, 'post', mat)
      },
    }
    const batches = new ModelBatches(createSceneUniforms(), scene, mock as ModelLibrary)
    const spec = ModelSchema.parse({ shape: 'voxel', ref: 'test:post' })
    batches.begin()
    batches.place(spec, 1, 0, 0, 0, undefined, false, 0, true, true)
    batches.place(spec, 2, 0, 0, 0, undefined, false, 0, false, true)
    batches.place(spec, 3, 0, 0, 0, undefined, false, 0, true, false)
    batches.end()
    const at = (mask: number) => {
      const mesh = scene.children.find((x) => x.layers.mask === mask) as InstancedMesh
      return Array.from({ length: mesh.count }, (_, i) => mesh.instanceMatrix.array[i * 16 + 12])
    }
    expect([at(Shown.Both), at(Shown.Shadow)]).toEqual([
      [1, 3],
      [1, 2],
    ])
    const ball = batches.ballOf(spec)!
    expect([ball.x, ball.y, ball.z]).toEqual([0, 0.5, 0])
    batches.dispose()
    geo.dispose()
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
