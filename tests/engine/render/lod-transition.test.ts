import {
  BoxGeometry,
  type BufferGeometry,
  type InstancedMesh,
  type Material,
  MeshLambertMaterial,
  Scene,
  ShaderLib,
  Uint8BufferAttribute,
  type WebGLRenderer,
} from 'three'
import { describe, expect, it } from 'vitest'
import { advanceLeaves, advanceLod, transitionMaterial } from '../../../src/engine/render/lodTransition'
import { ModelBatches } from '../../../src/engine/render/Batches'
import { ModelSchema } from '../../../src/engine/types'
import type { ModelLibrary } from '../../../src/engine/models/ModelLibrary'
import { keepLeaves, leafMaterial } from '../../../src/engine/models/leafMaterial'
import { growCards } from '../../../src/engine/models/leafCards'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { showLeaves } from '../../../src/engine/render/style'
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
  it('never makes the material of a thing ready with the bare shape of its shadow: it would be drawn by facets', () => {
    const scene = new Scene()
    const geo = new BoxGeometry()
    const bare = new BoxGeometry()
    bare.deleteAttribute('normal')
    const mat = new MeshLambertMaterial()
    const mock: Pick<ModelLibrary, 'voxelGeometry'> = {
      voxelGeometry(_, __, cb) {
        cb(geo, 1, 'jug', mat, undefined, { geo: bare, key: 'jug-all' })
      },
    }
    const batches = new ModelBatches(createSceneUniforms(), scene, mock as ModelLibrary)
    batches.begin()
    batches.place(ModelSchema.parse({ shape: 'voxel', ref: 'test:jug' }), 0, 0, 0, 0)
    batches.end()
    const meshes = scene.children as InstancedMesh[]
    const shade = meshes.find((m) => m.geometry === bare)!
    const seen = meshes.find((m) => m.geometry === geo)!
    expect(shade.castShadow).toBe(true)
    expect(shade.customDepthMaterial).toBeDefined()
    // (three.js picks flat shading by the shape a material is first linked with, and keeps to it)
    for (const m of meshes) if (m.material === seen.material) expect(m.geometry.hasAttribute('normal')).toBe(true)
    batches.dispose()
    for (const x of [geo, bare, mat]) x.dispose()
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
  it('makes the look it will have while someone stands behind it along with it, not when they do', () => {
    const { batches, scene, spec, place } = crown()
    batches.prepare(spec)
    batches.begin()
    batches.end()
    const made = scene.children.length
    expect(scene.children.filter((x) => x.visible)).toHaveLength(0)
    place(0.4, 1)
    expect(scene.children).toHaveLength(made)
    batches.dispose()
  })
  it('the single leaves are drawn before all else that is solid, so what they hide costs nothing', () => {
    const { scene, batches, leaves, place } = crown()
    place(0, 1)
    const others = scene.children.filter((x) => x !== leaves())
    expect(others.length).toBeGreaterThan(0)
    for (const x of others) expect(leaves().renderOrder).toBeLessThan(x.renderOrder)
    batches.dispose()
  })
  it('a crown opening round someone keeps its single leaves in their one draw: only how far it is open is told to it', () => {
    const { batches, leaves, place } = crown()
    place(0, 1)
    const mesh = leaves()
    const matrix = mesh.instanceMatrix.version
    const told = () => [mesh.count, mesh.instanceColor!.getX(0), mesh.instanceColor!.getY(0)]
    expect(told()).toEqual([1, 0, 1])
    place(0.25, 1)
    expect(leaves()).toBe(mesh)
    expect(told()).toEqual([1, 0.25, 1])
    place(1, 0.5)
    expect(told()).toEqual([1, 1, 0.5])
    expect(mesh.instanceMatrix.version).toBe(matrix)
    place(1, 0)
    expect(mesh.visible).toBe(false)
    batches.dispose()
  })
})

/** A tree of one ball of leaves in the batches. */
function crown() {
  const uniforms = createSceneUniforms()
  const scene = new Scene()
  const geo: BufferGeometry = new BoxGeometry(8, 8, 8).translate(0, 12, 0)
  const n = geo.getAttribute('position').count
  geo.setAttribute('crown', new Uint8BufferAttribute(new Uint8Array(n * 4).fill(255), 4, true))
  const of = (name: string) => geo.getAttribute(name).array
  const rules = { count: 20, size: 1, width: 0.5, stand: 0.4, droop: 0.5 }
  keepLeaves(geo, growCards({ position: of('position'), normal: of('normal'), uv: of('uv'), crown: of('crown'), index: geo.index!.array }, rules))
  const mesh = { file: 'test:trees', node: 'tree', size: 16, bright: 1, leaf: 0.2, leaves: rules }
  const material: Material = leafMaterial(uniforms, { map: null, normalMap: null, geometry: geo } as never, mesh as never, { l: '#7ab858', tint: 0.3, fill: 1 })
  const mock: Pick<ModelLibrary, 'voxelGeometry'> = {
    voxelGeometry(_, __, cb) {
      cb(geo, 0.15, 'tree', material)
    },
  }
  const batches = new ModelBatches(uniforms, scene, mock as ModelLibrary)
  const spec = ModelSchema.parse({ shape: 'voxel', ref: 'test:tree', instanced: true })
  return {
    batches,
    scene,
    spec,
    leaves: () => scene.children.find((x) => (x as InstancedMesh).geometry.hasAttribute('leafRoot')) as InstancedMesh,
    place(thin: number, out: number) {
      batches.begin()
      batches.place(spec, 1, 2, 3, 0, undefined, false, 0, true, true, 1, thin, 1, out)
      batches.end()
    },
  }
}

describe('the single leaves of a crown', () => {
  it('come out in their time as it comes near, are all out wherever one stops, and do not come and go at the line', () => {
    const s = advanceLod(undefined, 20, 18, 0, 0, 0)
    let frame = 0
    const at = (dist: number, reach = 13, skip = 1) => {
      advanceLod(s, dist, 18, (frame += skip), 0.1, 0)
      return advanceLeaves(s, dist, reach, 0.1, 0.5)
    }
    expect(at(14)).toBe(0)
    expect(at(12.9)).toBeCloseTo(0.2)
    for (let i = 0; i < 4; i++) at(12.9)
    expect(s.leaves).toBeCloseTo(1)
    expect(at(13.5)).toBeCloseTo(1) // (a step back over the line)
    expect(at(14.5)).toBeCloseTo(0.8)
    // the view moves away: there are none at all then
    for (let i = 0; i < 5; i++) at(5, 0)
    expect(s.leaves).toBe(0)
    // out of the picture and back again: nobody sees them come
    expect(at(5, 13, 3)).toBe(1)
  })
  it('are out or not at any zoom the camera stops at', () => {
    const { style } = createSceneUniforms()
    const leaves = { share: 1, from: 2.6, time: 0.5, reach: 13 }
    for (const [zoom, out] of [
      [2, 0],
      [2.65, 1],
      [2.5, 1],
      [2.4, 0],
      [3, 1],
      [5.8, 1],
    ] as const) {
      let reach = 0
      for (let i = 0; i < 60; i++) reach = showLeaves(style, leaves, zoom, 1 / 60)
      expect([zoom, style.uLeafCards.value.x, reach]).toEqual([zoom, out, out * 13])
    }
    expect(showLeaves(style, { ...leaves, share: 0 }, 5.8, 1 / 60)).toBe(0)
  })
})
