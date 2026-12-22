import { readFileSync } from 'node:fs'
import { it, expect, afterAll } from 'vitest'
import JSON5 from 'json5'
import * as T from 'three'
import type { PluginApi } from '@sdk'
import { stylize } from '../../../src/engine/render/style'
import { Registry } from '../../../src/engine/registry/Registry'
import { ModelLibrary } from '../../../src/engine/models/ModelLibrary'
import { ModelDefSchema, RigDefSchema } from '../../../src/engine/models/defs'
import { fishBody, gait } from '../../../src/plugins/fishing/body'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

const uniforms = createSceneUniforms()

const models = new Registry('models', ModelDefSchema)
const lib = new ModelLibrary(uniforms, models, new Registry('rigs', RigDefSchema))
const api = {
  registry: () => models,
  render: {
    three: T,
    stylize: <M extends T.Material>(m: M, o?: Parameters<typeof stylize>[2]) => stylize(uniforms, m, o),
    models: { voxel: lib.createVoxel.bind(lib) },
  },
} as unknown as PluginApi
const json = (path: string) => JSON5.parse(readFileSync(path, 'utf8'))
for (const d of json('content/collection/models.json5')) models.register(d, 'test')
const fish = ['collection', 'expeditions'].flatMap((k) =>
  (json('content/' + k + '/collection.species.json5').entries as { id: string; kind: string; model?: string }[])
    .filter((s) => s.kind === 'fish')
    .map((s) => s.model ?? s.id),
)
afterAll(() => lib.clear())
const meshOf = (v: ReturnType<typeof fishBody>) => v.body.children[0]!.children[0] as T.Mesh<T.BufferGeometry, T.MeshLambertMaterial>
function compile(material: T.Material) {
  const shader = { ...T.ShaderLib.lambert, uniforms: {} } as Parameters<typeof material.onBeforeCompile>[0]
  material.onBeforeCompile(shader, {} as T.WebGLRenderer)
  expect(shader.vertexShader).toContain('float beat=fishMotion.x')
  expect(shader.fragmentShader).toContain('fishMotion.z < 1.')
  expect(shader.fragmentShader).toContain('caustic(causticUV(vWaterBack.xy),uTime)')
  expect(shader.fragmentShader).toContain('smoothstep(.12,.72,fishDepth) * (1.0-uWaterCapture)')
  expect(shader.uniforms.uWaterCapture).toBe(uniforms.terrain.uWaterCapture)
  expect(shader.uniforms.uSwellOffset).toBe(uniforms.terrain.uSwellOffset)
  expect(shader.uniforms.uCaustics).toBe(uniforms.terrain.uCaustics)
  expect(shader.uniforms.uIce).toBe(uniforms.terrain.uIce)
  expect(shader.uniforms.uTime).toBe(uniforms.style.uTime)
  expect(shader.vertexShader.indexOf('float beat=fishMotion.x')).toBeLessThan(shader.vertexShader.indexOf('vWaterBack ='))
  return shader.uniforms.fishMotion!.value as T.Vector3
}
it('keeps fins, whiskers and arms attached by faces even without smoothing', () => {
  for (const id of fish) {
    const layers = models.get(id)!.layers!
    const width = layers[0]![0]!.length + 2,
      plane = width * (layers[0]!.length + 2)
    const cells = new Set<number>()
    layers.forEach((rows, y) =>
      rows.forEach((row, z) =>
        [...row].forEach((c, x) => {
          if (c !== '.') cells.add(y * plane + z * width + x)
        }),
      ),
    )
    const open = [cells.values().next().value!]
    cells.delete(open[0]!)
    for (const p of open) for (const delta of [1, -1, width, -width, plane, -plane]) if (cells.delete(p + delta)) open.push(p + delta)
    expect(cells.size, id).toBe(0)
  }
})
it('renders every catch as a submerged volume with hard voxel faces and a swim stroke', async () => {
  expect(new Set(fish).size).toBe(61)
  expect(new Set(fish.map(gait)).size).toBe(6)
  for (const id of fish) {
    await lib.getModel(id)
    const v = fishBody(api, id, 1.3)
    const mesh = meshOf(v)
    expect(mesh.castShadow).toBe(false)
    expect(mesh.material.depthWrite).toBe(true)
    expect(mesh.material.depthTest).toBe(true)
    expect(mesh.material.transparent).toBe(false)
    const def = models.get(id)!
    expect(def.style, id).toBe('blocks')
    expect(def.round, id).toBeUndefined()
    const normals = mesh.geometry.getAttribute('normal')
    const colors = mesh.geometry.getAttribute('color')
    const index = mesh.geometry.index!
    // No interpolated surface normals or blended colour across a triangle.
    for (let n = 0; n < index.count; n += 3) {
      const a = index.getX(n)
      if (Math.abs(normals.getX(a)) + Math.abs(normals.getY(a)) + Math.abs(normals.getZ(a)) !== 1) throw Error(id + ' has a rounded face')
      for (const attr of [normals, colors]) {
        for (let offset = 1; offset <= 2; offset++) {
          const b = index.getX(n + offset)
          if (attr.getX(a) !== attr.getX(b) || attr.getY(a) !== attr.getY(b) || attr.getZ(a) !== attr.getZ(b))
            throw Error(id + ' has a gradient across a voxel')
        }
      }
    }
    const box = new T.Box3().setFromObject(v.body, true)
    expect(box.max.y, id).toBeLessThan(0.31)
    expect(box.min.y, id).toBeGreaterThan(-0.31)
    expect(box.max.y - box.min.y, id).toBeGreaterThan(0.05)
    const u = compile(mesh.material)
    v.update(1, 1, 0.7)
    expect(u.z).toBe(0.7)
    v.dispose()
  }
})
it('shares cached geometry without sharing the beat or fade', async () => {
  const id = 'collection:koi'
  await lib.getModel(id)
  const a = fishBody(api, id, 1),
    b = fishBody(api, id, 1)
  const first = meshOf(a),
    second = meshOf(b)
  expect(first.geometry).toBe(second.geometry)
  const ma = compile(first.material),
    mb = compile(second.material)
  a.update(3, 1, 0)
  b.update(5, 0, 1)
  expect(a.body.visible).toBe(false)
  expect(ma.x).toBe(3)
  a.dispose()
  expect(mb.x).toBe(5)
  expect(b.body.visible).toBe(true)
  b.dispose()
})

it('keeps a volume with rounded geometry disabled', async () => {
  const blocks = new ModelLibrary(uniforms, models, new Registry('rigs', RigDefSchema))
  blocks.look.round = false
  try {
    for (const id of fish) {
      await blocks.getModel(id)
      const mesh = blocks.createVoxel(id, { scale: 1 }).children[0] as T.Mesh
      const size = new T.Box3().setFromObject(mesh, true).getSize(new T.Vector3())
      expect(Math.min(size.x, size.y, size.z), id).toBeGreaterThan(0)
    }
  } finally {
    blocks.clear()
  }
})

it('releases every owned material without disposing shared geometry over repeated pond visits', async () => {
  const ids = fish.slice(0, 40)
  for (const id of ids) await lib.getModel(id)
  for (const count of [0, 1, 10, 40]) {
    for (const mixed of [false, true]) {
      const group = new T.Group()
      let released = 0
      const views = Array.from({ length: count }, (_, i) => {
        const v = fishBody(api, mixed ? ids[i]! : ids[0]!, 1)
        group.add(v.body)
        meshOf(v).material.addEventListener('dispose', () => released++)
        meshOf(v).geometry.addEventListener('dispose', onDispose)
        return v
      })
      function onDispose() {
        throw Error('shared geometry freed')
      }
      for (let frame = 0; frame < 60; frame++) for (const v of views) v.update(frame * 0.06, 0.45, 1, 0.06, 0.35)
      expect(group.children).toHaveLength(count)
      for (const v of views) {
        const geo = meshOf(v).geometry
        v.dispose()
        geo.removeEventListener('dispose', onDispose)
      }
      expect(group.children).toHaveLength(0)
      expect(released).toBe(count)
    }
  }
})
