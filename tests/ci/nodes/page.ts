/** One scene drawn twice by the game's own modules, with GLSL materials and with node ones; put on a page by ../nodes.e2e.ts. */
import {
  ACESFilmicToneMapping,
  BasicShadowMap,
  Color,
  ConeGeometry,
  DirectionalLight,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Quaternion,
  Scene,
  ShaderChunk,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
  type BufferAttribute,
} from 'three'
import { letGoOnceUploaded } from '../../../src/engine/render/letGo'
import { NodeKit } from '../../../src/engine/render/nodes/kit'
import { penumbraScale, withPcss } from '../../../src/engine/render/pcss'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { stylize } from '../../../src/engine/render/style'
import { plant, type Trees } from './trees'

/**
 * `kind`: of the materials; `soft`: the soft shadows, `rough`: fewer samples of them on the plants; `many`: instances in each
 * of the two meshes; `curve`: how the world bends; `colours`: each instance its own; `into`: a picture of its own instead of the
 * canvas, as the game draws; `cold`: drawn without being compiled first, the ground's buffers let go of; `lamp`: one more light, a lamp with shadows; `rooms`: made ready for the light of a room too before the first picture; `trees`: trees instead of all else but the ground; `unshaded`: no shadows on anything; `flat`: drawn by facets, by the material's wish or for want of normals; `later`: what changes after the first frames: the size of the shadow map, or its kind, there and back.
 */
export interface Look {
  kind?: 'basic' | 'lambert' | 'standard'
  soft?: boolean
  rough?: boolean
  many?: number
  curve?: number
  colours?: boolean
  into?: boolean
  cold?: boolean
  lamp?: boolean
  rooms?: boolean
  trees?: Trees
  unshaded?: boolean
  flat?: 'shading' | 'normals'
  later?: 'size' | 'softness'
}
const [W, H, MAP, HALF] = [480, 300, 1024, 12]

const GLSL = { basic: MeshBasicMaterial, lambert: MeshLambertMaterial, standard: MeshStandardMaterial }

async function draw(nodes: boolean, look: Look): Promise<Uint8Array> {
  const {
    kind = 'lambert',
    soft = false,
    rough = false,
    many = 40,
    curve = 0,
    colours = false,
    into = false,
    cold = false,
    lamp = false,
    rooms = false,
    trees,
    unshaded = false,
    flat,
    later,
  } = look
  const renderer = new WebGLRenderer({ antialias: false })
  renderer.toneMapping = ACESFilmicToneMapping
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
  const bulb = new PointLight(0xffaa55, 60, 14, 2)
  bulb.position.set(-2, 4, 4)
  bulb.castShadow = true
  bulb.shadow.bias = -0.004
  bulb.visible = lamp
  scene.add(bulb)
  const kit = nodes ? new NodeKit(renderer, uniforms) : null
  const material = (color: number, sway = 0, roughShade = false) =>
    kit?.[kind]({ color }, { sway, roughShade }) ?? stylize(uniforms, new GLSL[kind]({ color }), { sway, roughShade, lamps: false })

  const ground = new Mesh(new PlaneGeometry(40, 40, 60, 60).rotateX(-Math.PI / 2), material(0x88aa55))
  const ball = new Mesh(new SphereGeometry(0.9, 32, 20), material(0xcc7744, 0.4))
  ball.position.set(0, 2.2, 5)
  // (the ball sways harder than the ground, which does not: materials alike but for that)
  // two meshes with one material and one geometry between them
  const [leaf, cone] = [material(0x4f8a3c, 0.1, rough), new ConeGeometry(0.35, 1.6, 7, 5).translate(0, 0.8, 0)]
  const up = new Vector3(0, 1, 0)
  const rows = [-1, 1].map((side) => {
    const mesh = new InstancedMesh(cone, leaf, many)
    for (let i = 0; i < many; i++) {
      const at = new Vector3(side * (0.6 + (i % 7) * 1.05), 0, Math.floor(i / 7) * (54 / many) - 4)
      mesh.setMatrixAt(i, new Matrix4().compose(at, new Quaternion().setFromAxisAngle(up, i), new Vector3(1, 0.7 + (i % 5) * 0.2, 1)))
      if (colours) mesh.setColorAt(i, new Color().setHSL((i % 10) / 10, 0.5, 0.6))
    }
    return mesh
  })
  const things: (Mesh | InstancedMesh)[] = trees ? [ground, ...plant(uniforms, nodes, trees)] : [ground, ball, ...rows]
  for (const o of things) {
    o.receiveShadow = !unshaded
    o.castShadow = o !== ground
    scene.add(o)
  }
  if (flat === 'shading') for (const o of things) (o.material as MeshLambertMaterial).flatShading = true
  if (flat === 'normals') for (const o of things) o.geometry.deleteAttribute('normal')
  const camera = new PerspectiveCamera(32, W / H, 1, 200)
  camera.position.set(3, 14, 20)
  camera.lookAt(0, 0.5, 1)
  const picture = into ? new WebGLRenderTarget(W, H) : null
  renderer.setRenderTarget(picture)
  if (cold) {
    // (the game keeps no copy of the ground once the card has it: were it let go of there too, nothing could bring it back)
    ground.geometry.computeBoundingSphere()
    for (const a of Object.values(ground.geometry.attributes)) letGoOnceUploaded(a as BufferAttribute)
  }
  const frames = async () => {
    for (let i = 0; i < 3; i++) {
      renderer.render(scene, camera)
      await Promise.resolve()
    }
  }
  const shadows = (on: boolean, size = MAP) => {
    renderer.shadowMap.type = on ? BasicShadowMap : PCFShadowMap
    sun.shadow.mapSize.set(size, size)
    sun.shadow.map?.dispose()
    sun.shadow.map = null
    if (on !== soft || size === MAP) for (const o of things) (o.material as MeshLambertMaterial).needsUpdate = true
  }
  if (!cold) await renderer.compileAsync(scene, camera)
  if (rooms) {
    bulb.visible = true
    await renderer.compileAsync(scene, camera)
    bulb.visible = false
  }
  await frames()
  if (later === 'size') shadows(soft, MAP * 2)
  if (later === 'softness') {
    shadows(!soft)
    await frames()
    shadows(soft)
  }
  if (later) await frames()
  const out = new Uint8Array(W * H * 4)
  if (picture) renderer.readRenderTargetPixels(picture, 0, 0, W, H, out)
  else {
    const gl = renderer.getContext()
    renderer.render(scene, camera)
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, out)
  }
  renderer.dispose()
  renderer.forceContextLoss()
  return out
}

/** What was drawn, to be looked at. */
function show(pixels: Uint8Array): string {
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H })
  const [to, data] = [canvas.getContext('2d')!, new ImageData(W, H)]
  for (let y = 0; y < H; y++) data.data.set(pixels.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4)
  for (let i = 3; i < data.data.length; i += 4) data.data[i] = 255
  to.putImageData(data, 0, 0)
  return canvas.toDataURL()
}

/** The mean difference (of 255), the share of numbers further than 8 apart, and how many colours there are in the picture at all. */
async function compare(look: Look): Promise<{ mean: number; far: number; colours: number; pictures: string[] }> {
  const [a, b] = [await draw(false, look), await draw(true, look)]
  let [sum, far] = [0, 0]
  const colours = new Set<number>()
  for (let i = 0; i < a.length; i++) {
    const apart = Math.abs(a[i]! - b[i]!)
    sum += apart
    if (apart > 8) far++
    if (i % 4 === 0) colours.add((a[i]! << 16) | (a[i + 1]! << 8) | a[i + 2]!)
  }
  return { mean: sum / a.length, far: far / a.length, colours: colours.size, pictures: [show(a), show(b)] }
}

ShaderChunk.shadowmap_pars_fragment = withPcss(ShaderChunk.shadowmap_pars_fragment)!
Object.assign(globalThis, { compare })
