/**
 * A wood of the game's own trees, drawn by three's new renderer with the island's node materials: by WebGPU or by WebGL2, all
 * else the same. Put on a page by tools/webgpu.mjs, which draws the two by turns.
 */
import {
  ACESFilmicToneMapping,
  BasicShadowMap,
  Color,
  DirectionalLight,
  HalfFloatType,
  HemisphereLight,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  NearestFilter,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Scene,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three'
import { RenderTarget, WebGPURenderer } from 'three/webgpu'
import type { ModelDef } from '../../../src/engine/models/defs'
import { leafCards, leafMaterial } from '../../../src/engine/models/leafMaterial'
import { treeNodes } from '../../../src/engine/models/leafNodes'
import { MeshLibrary } from '../../../src/engine/models/MeshLibrary'
import { IslandLambertMaterial, stylizeNodes } from '../../../src/engine/render/nodes/material'
import { ownShadow } from '../../../src/engine/render/nodes/shadow'
import { penumbraScale } from '../../../src/engine/render/pcss'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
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
interface Drawn {
  /** Of a frame, till the card was done with it; and till the script was. */
  ms: number[]
  cpu: number[]
  calls: number
  triangles: number
}

/** Trees of each kind: near ones with their single leaves, and the coarser copies far away. */
const [NEAR, FAR] = [4, 12]
const SUMMER = { l: '#5f9a3a', tint: 0.45, fill: 1 }
/** A voxel, in blocks. */
const VOXEL = 1 / 12
const [MAP, HALF] = [2048, 26]

async function start({ webgpu, width, height, kinds }: Wood) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  const renderer = new WebGPURenderer({ canvas, forceWebGL: !webgpu, antialias: false })
  await renderer.init()
  const { backend } = renderer as unknown as {
    backend: { isWebGPUBackend?: boolean; gl?: WebGL2RenderingContext; device?: { queue: { onSubmittedWorkDone(): Promise<void> } } }
  }
  if (!!backend.isWebGPUBackend !== webgpu) throw new Error(`asked for ${webgpu ? 'WebGPU' : 'WebGL2'}, got the other`)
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
  const into = new RenderTarget(width, height, { type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter })
  renderer.setRenderTarget(into)
  renderer.compileAsync && (await renderer.compileAsync(scene, camera))

  const nothing = new Scene()
  const pixel = new Uint16Array(4)
  const done = async () => {
    if (backend.device) return backend.device.queue.onSubmittedWorkDone()
    const gl = backend.gl!
    const was = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null)
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.HALF_FLOAT, pixel)
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, was)
  }
  const { _nodes, _animation } = renderer as unknown as { _nodes: { nodeFrame: { update(): void } }; _animation: { stop(): void } }
  // (three's own loop goes on in a page nobody draws in, and takes its share of the machine from the other one)
  _animation.stop()
  let time = 0
  const frame = () => {
    // (three draws the shadows once for each frame of the browser, and a loop that never lets go of the page is all one frame to it)
    _nodes.nodeFrame.update()
    uniforms.style.uTime.value = 3 + (time = (time + 1) % 60) * 0.02
    renderer.render(scene, camera)
    // (WebGPU hands its work over as it goes; WebGL would hold it back till it is asked for something)
    backend.gl?.flush()
  }
  return {
    /** `count` times `every` frames, the card waited for after each `every`. */
    async draw(count: number, every: number): Promise<Drawn> {
      const out: Drawn = { ms: [], cpu: [], calls: 0, triangles: 0 }
      for (let i = 0; i < count; i++) {
        const from = performance.now()
        for (let k = 0; k < every; k++) {
          renderer.info.reset()
          frame()
        }
        const sent = performance.now()
        const { drawCalls, triangles } = renderer.info.render
        Object.assign(out, { calls: drawCalls, triangles })
        await done()
        out.ms.push((performance.now() - from) / every)
        out.cpu.push((sent - from) / every)
      }
      return out
    },
    /** What the waiting itself takes: a frame with nothing in it. */
    async rest(count: number): Promise<number[]> {
      const out: number[] = []
      for (let i = 0; i < count; i++) {
        const from = performance.now()
        renderer.render(nothing, camera)
        await done()
        out.push(performance.now() - from)
      }
      return out
    },
    /** What is drawn at one moment, 0…255, from the top row. */
    async picture(): Promise<string> {
      time = 0
      frame()
      const raw = (await renderer.readRenderTargetPixelsAsync(into, 0, 0, width, height)) as Uint16Array
      // (rows of a WebGPU copy are filled up to 256 bytes)
      const stride = Math.round(raw.length / 4 / height)
      const out = Object.assign(document.createElement('canvas'), { width, height })
      const [to, data] = [out.getContext('2d')!, new ImageData(width, height)]
      const half = (h: number) => {
        const [e, f] = [(h >> 10) & 31, h & 1023]
        return (h & 0x8000 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + f / 1024) : 2 ** -14 * (f / 1024))
      }
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
          const [i, o] = [((webgpu ? y : height - 1 - y) * stride + x) * 4, (y * width + x) * 4]
          for (let k = 0; k < 3; k++) data.data[o + k] = Math.min(1, Math.max(0, half(raw[i + k]!))) ** (1 / 2.2) * 255
          data.data[o + 3] = 255
        }
      to.putImageData(data, 0, 0)
      return out.toDataURL()
    },
  }
}

Object.assign(globalThis, { start })
