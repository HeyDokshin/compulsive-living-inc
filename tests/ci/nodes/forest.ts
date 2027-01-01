/**
 * A wood of the game's own trees, drawn by three's new renderer with the island's node materials: by WebGPU or by WebGL2, all
 * else the same. Put on a page by tools/webgpu.mjs, which draws the two by turns.
 */
import {
  ACESFilmicToneMapping,
  BasicShadowMap,
  Color,
  DirectionalLight,
  HemisphereLight,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Scene,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three'
import type { ModelDef } from '../../../src/engine/models/defs'
import { leafCards, leafMaterial } from '../../../src/engine/models/leafMaterial'
import { treeNodes } from '../../../src/engine/models/leafNodes'
import { MeshLibrary } from '../../../src/engine/models/MeshLibrary'
import { IslandLambertMaterial, stylizeNodes } from '../../../src/engine/render/nodes/material'
import { ownShadow } from '../../../src/engine/render/nodes/shadow'
import { penumbraScale } from '../../../src/engine/render/pcss'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { measured, newRenderer } from './measured'
import { evening } from './trees'

type Spec = NonNullable<ModelDef['mesh']>
interface Wood {
  webgpu: boolean
  /** In pixels. */
  width: number
  height: number
  /** The kinds of trees, as in content/nature/models.json5. */
  kinds: Spec[]
}
/** Trees of each kind: near ones with their single leaves, and the coarser copies far away. */
const [NEAR, FAR] = [4, 12]
const SUMMER = { l: '#5f9a3a', tint: 0.45, fill: 1 }
/** A voxel, in blocks. */
const VOXEL = 1 / 12
const [MAP, HALF] = [2048, 26]

async function start({ webgpu, width, height, kinds }: Wood) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  const renderer = await newRenderer(canvas, webgpu)
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = BasicShadowMap

  const uniforms = createSceneUniforms()
  uniforms.weather.uWeatherOn.value = 1
  uniforms.style.uFoliageLight.value = 1
  uniforms.style.uTrunkMoss.value = 0.8
  uniforms.style.uCurve.value = 0.002
  uniforms.style.uCurveDir.value.set(0, -1)
  uniforms.style.uLeafCards.value.set(1, 24)
  evening(uniforms)
  // (by day no lamp is on)
  uniforms.weather.uLampGrid.value.w = uniforms.weather.uLampCount.value = 0
  uniforms.gi.uGILampsOn.value = 0

  const scene = new Scene()
  scene.background = new Color(0x9fd3e6)
  const sun = new DirectionalLight(0xffffff, 2.5)
  sun.position.set(12, 20, 8)
  sun.castShadow = true
  sun.shadow.mapSize.set(MAP, MAP)
  Object.assign(sun.shadow.camera, { left: -HALF, right: HALF, top: HALF, bottom: -HALF, near: 1, far: 70 })
  sun.shadow.bias = -0.00035
  sun.shadow.normalBias = 0.035
  sun.shadow.radius = penumbraScale(0.035, 1, 70, HALF, MAP)
  ownShadow(sun)
  scene.add(sun, new HemisphereLight(0xffffff, 0x667755, 1))
  const ground = new Mesh(new PlaneGeometry(90, 90, 90, 90).rotateX(-Math.PI / 2), stylizeNodes(uniforms, new IslandLambertMaterial({ color: 0x88aa55 })))
  ground.receiveShadow = true
  scene.add(ground)

  const files = { 'nature:trees': { pictures: { fine: 'fine', small: 'fine' }, url: '/trees.glb' }, fine: { url: '/trees_fine.glb' } }
  const library = new MeshLibrary(
    uniforms,
    { get: (id: keyof typeof files) => files[id], all: () => kinds.map((mesh) => ({ mesh })) } as never,
    { add() {}, drop() {} } as never,
  )
  const looks = treeNodes(uniforms)
  // the same wood every time
  let seed = 7
  const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const up = new Vector3(0, 1, 0)
  const stand = (geometry: BufferGeometry, material: Material, places: Matrix4[], numbers: [number, number, number] | null) => {
    const mesh = new InstancedMesh(geometry, material, places.length)
    places.forEach((m, i) => mesh.setMatrixAt(i, m))
    if (numbers) mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(places.flatMap(() => numbers)), 3)
    mesh.receiveShadow = true
    // (the single leaves cast none in the game either)
    mesh.castShadow = !numbers
    mesh.frustumCulled = false
    scene.add(mesh)
  }
  for (const spec of kinds) {
    const model = await library.load(spec)
    const { geometry, lod, size } = model
    const material = leafMaterial(uniforms, model, spec, SUMMER)
    const made = looks.of(material)!
    const places = (count: number, from: number, deep: number) =>
      Array.from({ length: count }, () => {
        const at = new Vector3((chance() - 0.5) * (13 + from), 0, 8 - from - chance() * deep)
        const k = VOXEL * (0.85 + chance() * 0.3)
        const turned = new Quaternion().setFromAxisAngle(up, chance() * Math.PI * 2)
        const middle = new Matrix4().makeTranslation(-size[0] / 2, 0, -size[2] / 2)
        return new Matrix4().compose(at, turned, new Vector3(k, k, k)).multiply(middle)
      })
    const near = places(NEAR, 0, 9)
    stand(geometry, made, near, null)
    const cards = leafCards(material, geometry)
    if (cards) stand(cards.geometry, looks.of(cards.material)!, near, [0, 1, 0])
    if (lod) stand(lod, made, places(FAR, 9, 14), null)
  }
  const camera = new PerspectiveCamera(32, width / height, 1, 200)
  camera.position.set(0, 8, 19)
  camera.lookAt(0, 0.6, 2)
  return measured(renderer, scene, camera, [width, height], (time) => void (uniforms.style.uTime.value = time))
}

Object.assign(globalThis, { start })
