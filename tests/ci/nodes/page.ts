/** One scene drawn twice by the game's own modules, with GLSL materials and with node ones; put on a page by ../nodes.e2e.ts. */
import {
  BasicShadowMap,
  Color,
  ConeGeometry,
  DirectionalLight,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Scene,
  ShaderChunk,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
} from 'three'
import { NodeKit } from '../../../src/engine/render/nodes/kit'
import { penumbraScale, withPcss } from '../../../src/engine/render/pcss'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { stylize } from '../../../src/engine/render/style'

/** `soft`: the soft shadows; `many`: instances in each of the two meshes; `curve`: how the world bends; `colours`: each instance its own. */
export interface Look {
  soft?: boolean
  many?: number
  curve?: number
  colours?: boolean
}
const [W, H, MAP, HALF] = [480, 300, 1024, 12]

async function draw(nodes: boolean, { soft = false, many = 40, curve = 0, colours = false }: Look): Promise<Uint8Array> {
  const renderer = new WebGLRenderer({ antialias: false })
  renderer.setSize(W, H, false)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = soft ? BasicShadowMap : PCFShadowMap
  const uniforms = createSceneUniforms()
  uniforms.style.uTime.value = 3.3
  uniforms.style.uCurve.value = curve
  uniforms.style.uCurveDir.value.set(0.3, -0.95).normalize()
  const scene = new Scene()
  scene.background = new Color(0x9fd3e6)
  const sun = new DirectionalLight(0xffffff, 2.5)
  sun.position.set(12, 20, 8)
  sun.castShadow = true
  sun.shadow.mapSize.set(MAP, MAP)
  Object.assign(sun.shadow.camera, { left: -HALF, right: HALF, top: HALF, bottom: -HALF, near: 1, far: 60 })
  sun.shadow.bias = -0.00035
  sun.shadow.normalBias = 0.035
  sun.shadow.radius = soft ? penumbraScale(0.035, 1, 60, HALF, MAP) : 2
  scene.add(sun, new HemisphereLight(0xffffff, 0x667755, 1))
  const kit = nodes ? new NodeKit(renderer, uniforms, sun) : null
  kit?.softShadows(soft)
  const material = (color: number, sway = 0) =>
    kit?.lambert({ color }, { sway }) ?? stylize(uniforms, new MeshLambertMaterial({ color }), { sway, lamps: false })

  const ground = new Mesh(new PlaneGeometry(40, 40, 60, 60).rotateX(-Math.PI / 2), material(0x88aa55))
  const ball = new Mesh(new SphereGeometry(0.9, 32, 20), material(0xcc7744))
  ball.position.set(0, 2.2, 5)
  // two meshes with one material and one geometry between them
  const [plant, cone] = [material(0x4f8a3c, 0.1), new ConeGeometry(0.35, 1.6, 7, 5).translate(0, 0.8, 0)]
  const up = new Vector3(0, 1, 0)
  const rows = [-1, 1].map((side) => {
    const mesh = new InstancedMesh(cone, plant, many)
    for (let i = 0; i < many; i++) {
      const at = new Vector3(side * (0.6 + (i % 7) * 1.05), 0, Math.floor(i / 7) * (54 / many) - 4)
      mesh.setMatrixAt(i, new Matrix4().compose(at, new Quaternion().setFromAxisAngle(up, i), new Vector3(1, 0.7 + (i % 5) * 0.2, 1)))
      if (colours) mesh.setColorAt(i, new Color().setHSL((i % 10) / 10, 0.5, 0.6))
    }
    return mesh
  })
  for (const o of [ground, ball, ...rows]) {
    o.receiveShadow = true
    o.castShadow = o !== ground
    scene.add(o)
  }
  const camera = new PerspectiveCamera(32, W / H, 1, 200)
  camera.position.set(3, 14, 20)
  camera.lookAt(0, 0.5, 1)
  await renderer.compileAsync(scene, camera)
  // (twice: a geometry whose buffers were let go of after the first would show in the second)
  for (let i = 0; i < 2; i++) {
    renderer.render(scene, camera)
    await Promise.resolve()
  }
  renderer.render(scene, camera)
  const [gl, out] = [renderer.getContext(), new Uint8Array(W * H * 4)]
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, out)
  renderer.dispose()
  renderer.forceContextLoss()
  return out
}

/** The mean difference (of 255), the share of numbers further than 8 apart, and how many colours there are in the picture at all. */
async function compare(look: Look): Promise<{ mean: number; far: number; colours: number }> {
  const [a, b] = [await draw(false, look), await draw(true, look)]
  let [sum, far] = [0, 0]
  const colours = new Set<number>()
  for (let i = 0; i < a.length; i++) {
    const apart = Math.abs(a[i]! - b[i]!)
    sum += apart
    if (apart > 8) far++
    if (i % 4 === 0) colours.add((a[i]! << 16) | (a[i + 1]! << 8) | a[i + 2]!)
  }
  return { mean: sum / a.length, far: far / a.length, colours: colours.size }
}

ShaderChunk.shadowmap_pars_fragment = withPcss(ShaderChunk.shadowmap_pars_fragment)!
Object.assign(globalThis, { compare })
