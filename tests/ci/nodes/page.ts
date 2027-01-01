/** One scene drawn twice by the game's own modules, with GLSL materials and with node ones; put on a page by ../nodes.e2e.ts. */
import {
  ACESFilmicToneMapping,
  BackSide,
  BasicShadowMap,
  Bone,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Quaternion,
  Scene,
  ShaderChunk,
  Skeleton,
  SkinnedMesh,
  SphereGeometry,
  Uint16BufferAttribute,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
  type BufferAttribute,
  type Material,
  type Side,
} from 'three'
import { letGoOnceUploaded } from '../../../src/engine/render/letGo'
import { NodeKit } from '../../../src/engine/render/nodes/kit'
import { penumbraScale, withPcss } from '../../../src/engine/render/pcss'
import { probeShader, reflectsRoom } from '../../../src/engine/render/RoomReflections'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { stylize, type StyleOptions } from '../../../src/engine/render/style'
import { lightAt, type Hour } from './hours'
import { blots } from './pictures'
import { plant, type LampsBy, type Trees } from './trees'
import { byNormal as colourByNormal, fall, mark, patch, type Weather } from './weather'

/**
 * `kind`: of the materials (`glazed`: `physical` with a coat, as the finish of a vase), `grey`: all of one plain grey, `glows`: with some light of their own; `bones`: things with bones and one without, of one material; `hour`: the light of the game's own day, or of a room, instead of a plain sun, `lampsBy`: how its lamps are chosen; `softClouds`: those of the plain sky; `mirror`: `standard` ones mirror the sky; `style`: more of what `stylize` is told, for all; `soft`: the soft shadows, `rough`: fewer samples of them on the plants; `many`: instances in each
 * of the two meshes; `curve`: how the world bends; `colours`: each instance its own; `into`: a picture of its own instead of the
 * canvas, as the game draws; `cold`: drawn without being compiled first, the ground's buffers let go of; `lamp`: one more light, a lamp with shadows, `push`: how far they are taken along the normal; `bake`: how far the bounced light is from one bake to the next; `weather`: what falls on it all, `seen`: leaves seen from their back too, or only so; `byNormal`: coloured by which way it looks; `dryToo`: one more thing, alike but out of the weather; `close`: seen from near by, `relief`: threads and grain drawn on it; `rooms`: made ready for the light of a room too before the first picture; `trees`: trees instead of all else but the ground; `unshaded`: no shadows on anything; `flat`: drawn by facets, by the material's wish or for want of normals; `later`: what changes after the first frames: the size of the shadow map, or its kind, there and back; a lamp is lit; the room is pictured anew.
 */
export interface Look {
  kind?: 'basic' | 'lambert' | 'standard' | 'glazed'
  grey?: boolean
  glows?: boolean
  bones?: boolean
  hour?: Hour
  lampsBy?: LampsBy
  softClouds?: boolean
  mirror?: boolean
  style?: Pick<StyleOptions, 'lamps' | 'thin' | 'shadeLoops' | 'hideUnderSnow' | 'rooted'>
  weather?: Weather
  seen?: 'both' | 'back'
  byNormal?: boolean
  dryToo?: boolean
  close?: boolean
  relief?: boolean
  soft?: boolean
  rough?: boolean
  many?: number
  curve?: number
  colours?: boolean
  into?: boolean
  cold?: boolean
  lamp?: boolean
  push?: number
  bake?: number
  rooms?: boolean
  trees?: Trees
  unshaded?: boolean
  flat?: 'shading' | 'normals'
  later?: 'size' | 'softness' | 'lamp' | 'room'
}
const [W, H, MAP, HALF] = [480, 300, 1024, 12]

const GLSL = { basic: MeshBasicMaterial, lambert: MeshLambertMaterial, standard: MeshStandardMaterial, glazed: MeshPhysicalMaterial }
/** Shiny enough to show what it mirrors. */
const GLOSS = { basic: {}, lambert: {}, standard: { roughness: 0.55 }, glazed: { roughness: 0.48, clearcoat: 0.95, clearcoatRoughness: 0.105 } }

/** A post with two bones, the upper one turned. */
function bent(material: Material, x: number): SkinnedMesh {
  const geometry = new CylinderGeometry(0.5, 0.5, 4, 16, 12).translate(0, 2, 0)
  const at = geometry.getAttribute('position')
  const upper = (i: number) => Math.min(1, Math.max(0, at.getY(i) / 2 - 0.5))
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(Array.from({ length: at.count }, () => [0, 1, 0, 0]).flat(), 4))
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(Array.from({ length: at.count }, (_, i) => [1 - upper(i), upper(i), 0, 0]).flat(), 4))
  const mesh = new SkinnedMesh(geometry, material)
  const [foot, top] = [new Bone(), new Bone()]
  top.position.y = 2
  mesh.add(foot.add(top))
  mesh.position.set(x, 0, 4)
  mesh.bind(new Skeleton([foot, top]))
  top.rotation.z = x / 3
  return mesh
}

async function draw(nodes: boolean, look: Look): Promise<Uint8Array> {
  const {
    kind = 'lambert',
    grey = false,
    glows = false,
    bones = false,
    hour,
    lampsBy,
    softClouds = false,
    mirror = false,
    style: told = {},
    weather,
    seen,
    byNormal = false,
    dryToo = false,
    close = false,
    relief = false,
    soft = false,
    rough = false,
    many = 40,
    curve = 0,
    colours = false,
    into = false,
    cold = false,
    lamp = false,
    push = 0.02,
    bake,
    rooms = false,
    trees,
    unshaded = false,
    flat,
    later,
  } = look
  // (all of it is out in the weather, but for plants: those the snow buries)
  const { hideUnderSnow = false, rooted = false, ...style }: StyleOptions = { ...told, weather: !!weather && kind !== 'basic' }
  const plants = rooted || hideUnderSnow ? { rooted, hideUnderSnow, weather: false } : {}
  const normalMap = relief ? blots(64, (n, x) => [100 + n * 60, 150 - n * 50 + 20 * Math.sin(x * 40), 240]) : undefined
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
  const sky = new HemisphereLight(0xffffff, 0x667755, 1)
  scene.add(sun, sky)
  const bulb = new PointLight(0xffaa55, 60, 14, 2)
  bulb.position.set(-2, 4, 4)
  bulb.castShadow = true
  // (as `SceneLighting.hang` does)
  bulb.shadow.bias = -0.003
  bulb.shadow.normalBias = push
  bulb.shadow.radius = 3
  bulb.shadow.camera.near = 0.5
  bulb.visible = lamp
  scene.add(bulb)
  const kit = nodes ? new NodeKit(renderer, uniforms) : null
  const material = (color: number, sway = 0, roughShade = false, more: StyleOptions = {}, side?: Side): Material => {
    const look = {
      color: grey ? 0x808080 : color,
      ...GLOSS[kind],
      ...(glows && { emissive: 0x806030 }),
      ...(normalMap && { normalMap }),
      ...((style.thin || more.rooted) && { side: DoubleSide }),
      ...(side !== undefined && { side }),
    }
    const styled = { sway, roughShade, ...style, ...more }
    if (kit) {
      const made = kit[kind === 'glazed' ? 'physical' : kind](look, styled)
      if (weather) mark(made, true, weather)
      if (byNormal) colourByNormal(made, true)
      return made
    }
    const made = new GLSL[kind](look)
    if (weather) mark(made, false, weather)
    if (byNormal) colourByNormal(made, false)
    if (made instanceof MeshPhysicalMaterial) {
      made.onBeforeCompile = (shader) => probeShader(uniforms.probe, shader)
      made.customProgramCacheKey = () => 'glazed'
      reflectsRoom(uniforms.probe, made)
    }
    return stylize(uniforms, made, styled)
  }
  const light = hour ? lightAt(hour, lampsBy, { renderer, scene, uniforms, sun, sky, bulb }) : null
  if (weather) fall(uniforms, weather)
  if (bake !== undefined) uniforms.gi.uGIMix.value = bake

  const ground = new Mesh(new PlaneGeometry(40, 40, 60, 60).rotateX(-Math.PI / 2), material(0x88aa55))
  // (just under the lowest of the water)
  if (weather?.sunk) ground.position.y = 0.8
  const ball = new Mesh(new SphereGeometry(0.9, 32, 20), material(0xcc7744, 0.4))
  ball.position.set(0, 2.2, 5)
  // (the ball sways harder than the ground, which does not: materials alike but for that)
  // two meshes with one material and one geometry between them (petals: sheets, some seen from behind)
  const sheet = () => new PlaneGeometry(0.8, 1.6, 2, 5)
  const shape = () => (seen ? sheet().rotateX(seen === 'back' ? 2 : -1.1) : style.thin ? sheet() : new ConeGeometry(0.35, 1.6, 7, 5))
  const [leaf, cone] = [
    material(0x4f8a3c, 0.1, rough, plants, seen && { both: DoubleSide, back: BackSide }[seen]),
    rooted ? patch() : shape().translate(0, 0.8, 0),
  ]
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
  const things: (Mesh | InstancedMesh)[] = trees ? [ground, ...plant(uniforms, nodes, { ...trees, weather })] : [ground, ball, ...rows]
  if (dryToo) {
    const dry = new Mesh(ball.geometry, material(0xcc7744, 0.4, false, { weather: false }))
    dry.position.set(-3, 2.2, 5)
    things.push(dry)
  }
  if (bones) things.splice(1, things.length, bent(ball.material, -2), ball, bent(ball.material, 2))
  for (const o of things) {
    o.receiveShadow = !unshaded
    o.castShadow = o !== ground
    scene.add(o)
  }
  if (flat === 'shading') for (const o of things) (o.material as MeshLambertMaterial).flatShading = true
  if (flat === 'normals') for (const o of things) o.geometry.deleteAttribute('normal')
  if (softClouds) uniforms.gi.uCloudBase.value = 0
  light?.picture()
  if (mirror) for (const o of things) Object.assign(o.material, { envMap: light!.mirror(), envMapIntensity: 0.4 })
  const camera = new PerspectiveCamera(32, W / H, 1, 200)
  if (close) camera.position.set(1.2, 4.6, 9)
  else camera.position.set(3, 14, 20)
  camera.lookAt(0, close ? 2 : 0.5, close ? 5 : 1)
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
  if (rooms) {
    // (in and out again: what was made ready is what is drawn, nothing is linked while one waits)
    const linked = new Set(renderer.info.programs)
    for (const inside of [true, false]) {
      bulb.visible = inside
      await frames()
    }
    // (the lamp's shadows are drawn by materials of three's own, for GLSL and nodes alike)
    const more = renderer.info.programs!.filter((p) => !linked.has(p)).map((p) => (p as unknown as { type: string }).type)
    if (more.some((type) => type !== 'MeshDistanceMaterial')) throw new Error(`linked on entering a room: ${more.join()}`)
  }
  if (later === 'size') shadows(soft, MAP * 2)
  if (later === 'softness') {
    shadows(!soft)
    await frames()
    shadows(soft)
  }
  if (later === 'lamp') bulb.visible = true
  if (later === 'room') light!.picture(true)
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
