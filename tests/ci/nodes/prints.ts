/** Prints in the snow and wet ones of shoes, drawn by GLSL and by nodes; put on a page by ../nodes-prints.e2e.ts. */
import * as THREE from 'three'
import { uv, vec2, vec4 } from 'three/tsl'
import { NodeMaterial, type Node } from 'three/webgpu'
import type { PluginApi } from '../../../src/sdk'
import { renderConfig } from '../../../src/engine/engineConfig/render'
import { PRINTS_GLSL } from '../../../src/engine/render/ground/prints'
import { NodesBridge } from '../../../src/engine/render/nodes/bridge'
import { NodeKit } from '../../../src/engine/render/nodes/kit'
import { printNodes, snowPrint, snowPrintSlope } from '../../../src/engine/render/nodes/prints'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { SnowPrints, type PrintLook } from '../../../src/engine/render/SnowPrints'
import { stylize } from '../../../src/engine/render/style'
import { Footprints } from '../../../src/plugins/player/footprints'

/** A foot comes down: x, z, yaw, side (-1 left, 1 right), and its length if not a grown one's. */
type Foot = [number, number, number, -1 | 1, number?]
/** One thing after another: feet, a frame (so many seconds, the camera over x, z, sees so far), another way to draw, other settings. */
export type Step =
  { feet: Foot[] } | { frame: { dt?: number; x?: number; z?: number; reach?: number } } | { nodes: boolean } | { rim: number } | { most: number }
export interface Walk {
  steps: Step[]
  /** Side of the map (texels). */
  map?: number
  snowfall?: number
}
const FOOT = 0.33
const SNOW = 0.5

type Uniforms = ReturnType<typeof createSceneUniforms>

/** The map as it is after a walk. `family`: null — by GLSL all the way, whatever the steps say. */
export function walked(renderer: THREE.WebGLRenderer, { steps, map = 512, snowfall = 0 }: Walk, nodes: boolean | null) {
  const uniforms = createSceneUniforms()
  uniforms.snow.uSnow.value = 1
  const prints = new SnowPrints(uniforms)
  prints.snowfall = snowfall
  let made = 0
  const family = { printNodes: (look: PrintLook) => (made++, printNodes(look)) }
  const holder = { prints: nodes ? family : null }
  const look = { ...renderConfig.parse({}).terrain.prints, map }
  prints.configure(look, holder)
  for (const step of steps) {
    if ('feet' in step) for (const [x, z, yaw, side, length = FOOT] of step.feet) prints.press(x, z, yaw, length, side, SNOW)
    else if ('frame' in step) prints.update(renderer, step.frame.dt ?? 0, step.frame.x ?? 0, step.frame.z ?? 0, step.frame.reach ?? 4)
    else if ('nodes' in step) holder.prints = nodes === null || !step.nodes ? null : family
    else prints.configure(Object.assign(look, step), holder)
  }
  return { uniforms, prints, made, size: look.map }
}

/** `bridge`: it draws node materials too. */
const newRenderer = (bridge: boolean) => {
  const renderer = new THREE.WebGLRenderer({ antialias: false })
  // (as the game has it: none of this may reach the map)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.setClearColor(0x336699, 0.5)
  if (bridge) new NodesBridge(renderer).install()
  return renderer
}
const gone = (renderer: THREE.WebGLRenderer) => {
  renderer.dispose()
  renderer.forceContextLoss()
}

function texels(renderer: THREE.WebGLRenderer, map: THREE.Texture, size: number): Float32Array {
  const gl = renderer.getContext() as WebGL2RenderingContext
  renderer.setRenderTarget((map as THREE.Texture & { renderTarget: THREE.WebGLRenderTarget }).renderTarget)
  const all = new Float32Array(size * size * 4)
  gl.readPixels(0, 0, size, size, gl.RGBA, gl.FLOAT, all)
  renderer.setRenderTarget(null)
  return Float32Array.from({ length: size * size * 2 }, (_, i) => all[(i >> 1) * 4 + (i & 1)]!)
}

/** The furthest and the mean, over every `every`th number from the `from`th. */
function between(a: ArrayLike<number>, b: ArrayLike<number>, from = 0, every = 1): { mean: number; most: number } {
  let [sum, most, n] = [0, a.length === b.length ? 0 : Infinity, 0]
  for (let i = from; i < a.length; i += every, n++) {
    const d = Math.abs(a[i]! - b[i]!)
    sum += d
    // (written so that what is no number at all is the furthest)
    if (!(d <= most)) most = Number.isNaN(d) ? Infinity : d
  }
  return { mean: sum / n, most }
}
const range = (a: Float32Array, from: number): [number, number] => {
  let [low, high] = [Infinity, -Infinity]
  for (let i = from; i < a.length; i += 2) [low, high] = [Math.min(low, a[i]!), Math.max(high, a[i]!)]
  return [low, high]
}

/** The map by GLSL alone and as the walk says, texel by texel: heights (blocks) and how packed the snow is (0…1). */
function map(walk: Walk) {
  const maps = [null, true].map((nodes) => {
    const renderer = newRenderer(!!nodes)
    // what each drawing of it was drawn by, one after another
    const by: string[] = []
    const draw = renderer.render.bind(renderer)
    renderer.render = (what, camera) => {
      const { type } = (what as THREE.Mesh<THREE.BufferGeometry, THREE.Material>).material
      if (by.at(-1) !== type) by.push(type)
      draw(what, camera)
    }
    const { uniforms, made, size, prints } = walked(renderer, walk, nodes)
    const { uPrints, uPrintsAt } = uniforms.prints
    const out = { all: texels(renderer, uPrints.value!, size), at: [...uPrintsAt.value], made, by, size, cleared: renderer.getClearAlpha() }
    prints.dispose()
    gone(renderer)
    return out
  })
  const [glsl, nodes] = maps as [(typeof maps)[0], (typeof maps)[0]]
  let trodden = 0
  for (let i = 1; i < glsl.all.length; i += 2) if (glsl.all[i]! > 0) trodden++
  return {
    height: between(glsl.all, nodes.all, 0, 2),
    packed: between(glsl.all, nodes.all, 1, 2),
    heights: range(glsl.all, 0),
    trodden: trodden / (glsl.size * glsl.size),
    made: nodes.made,
    by: [glsl.by, nodes.by],
    same: JSON.stringify(glsl.at) === JSON.stringify(nodes.at) && glsl.cleared === nodes.cleared && glsl.made === 0,
    pictures: [show(glsl.all, glsl.size), show(nodes.all, nodes.size)],
  }
}

function show(all: Float32Array, size: number): string {
  const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size })
  const [to, data] = [canvas.getContext('2d')!, new ImageData(size, size)]
  for (let i = 0; i < size * size; i++) data.data.set([128 + all[i * 2]! * 1400, all[i * 2 + 1]! * 255, 128, 255], i * 4)
  to.putImageData(data, 0, 0)
  return canvas.toDataURL()
}

/** A square of the ground to read the map over: its corner, its side, points to a side. */
export interface Patch {
  x: number
  z: number
  side: number
  points: number
}
/** What the ground's shader is told there: the print and its slope at a pixel each, as nodes. */
export function readingNodes(prints: Uniforms['prints'], { x, z, side }: Patch): NodeMaterial {
  const material = new NodeMaterial()
  const xz = (uv() as unknown as Node<'vec2'>).mul(side).add(vec2(x, z)).toVar()
  material.fragmentNode = vec4(snowPrint(prints, xz), snowPrintSlope(prints, xz))
  return material
}
const readingGlsl = (prints: Uniforms['prints'], { x, z, side }: Patch) =>
  new THREE.ShaderMaterial({
    uniforms: prints,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv; ${PRINTS_GLSL}
void main() { vec2 xz = vUv * ${side.toFixed(6)} + vec2(${x.toFixed(6)}, ${z.toFixed(6)}); gl_FragColor = vec4(snowPrint(xz), snowPrintSlope(xz)); }`,
  })
export function quad(material: THREE.Material): [THREE.Mesh, THREE.OrthographicCamera] {
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2)
  camera.position.z = 1
  return [new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material), camera]
}
export const floats = (side: number) => new THREE.WebGLRenderTarget(side, side, { type: THREE.FloatType, depthBuffer: false })

function read(renderer: THREE.WebGLRenderer, material: THREE.Material, { points }: Patch): Float32Array {
  const target = floats(points)
  renderer.setRenderTarget(target)
  renderer.render(...quad(material))
  const out = new Float32Array(points * points * 4)
  renderer.readRenderTargetPixels(target, 0, 0, points, points, out)
  renderer.setRenderTarget(null)
  return out
}

/** The map between its texels, as the graphics card has it (WebGL: its first row is the lowest z). */
function smooth(all: Float32Array, size: number, u: number, v: number, of: 0 | 1): number {
  const [x, y] = [u * size - 0.5, v * size - 0.5]
  const [i, j] = [Math.floor(x), Math.floor(y)]
  const at = (a: number, b: number) => all[(Math.max(0, Math.min(size - 1, b)) * size + Math.max(0, Math.min(size - 1, a))) * 2 + of]!
  const [f, g] = [x - i, y - j]
  return (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g
}

/** One map read over a square of ground by GLSL, by nodes, and by hand. */
function reading({ walk, patch }: { walk: Walk; patch: Patch }) {
  const renderer = newRenderer(true)
  const { uniforms, size } = walked(renderer, walk, null)
  // (the nodes are made before there is anything to read, as a material of the ground is)
  const later = createSceneUniforms().prints
  const byNodes = readingNodes(later, patch)
  read(renderer, byNodes, patch)
  later.uPrints.value = uniforms.prints.uPrints.value
  later.uPrintsAt.value = uniforms.prints.uPrintsAt.value
  const [glsl, nodes] = [read(renderer, readingGlsl(uniforms.prints, patch), patch), read(renderer, byNodes, patch)]
  const all = texels(renderer, uniforms.prints.uPrints.value!, size)
  const [x0, z0, span] = uniforms.prints.uPrintsAt.value
  const hand = new Float32Array(glsl.length)
  const n = patch.points
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const [u, v] = [(patch.x + ((i + 0.5) / n) * patch.side - x0) / span, (patch.z + ((j + 0.5) / n) * patch.side - z0) / span]
      const texel = 1 / size
      const high = (a: number, b: number) => smooth(all, size, u + a, v + b, 0)
      const slope = (d: number) => d / ((2 * span) / size)
      hand.set([high(0, 0), smooth(all, size, u, v, 1), slope(high(texel, 0) - high(-texel, 0)), slope(high(0, texel) - high(0, -texel))], (j * n + i) * 4)
    }
  const kinds = [0, 1, 2, 3]
  const spread = kinds.map((k) => {
    let [low, high] = [Infinity, -Infinity]
    for (let i = k; i < hand.length; i += 4) [low, high] = [Math.min(low, hand[i]!), Math.max(high, hand[i]!)]
    return high - low
  })
  gone(renderer)
  return { between: kinds.map((k) => between(glsl, nodes, k, 4).most), hand: kinds.map((k) => between(hand, nodes, k, 4).mean), spread }
}

/**
 * Of one print read round the foot that made it (`out`: the four numbers a point, the first row the lowest z): how deep it is
 * under the foot, where the middle of what is pressed in lies (across the foot and along it, in its lengths), how much higher
 * the snow is pushed before the toe than behind the heel, and how much is pressed in further off than a foot is long.
 */
export function printed(out: ArrayLike<number>, patch: Patch, [x, z, yaw, , length = FOOT]: Foot) {
  const n = patch.points
  const [s, c] = [Math.sin(yaw), Math.cos(yaw)]
  let [under, across, along, weight, toe, heel, off] = [0, 0, 0, 0, 0, 0, 0]
  let nearest = Infinity
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const [dx, dz] = [(patch.x + ((i + 0.5) / n) * patch.side - x) / length, (patch.z + ((j + 0.5) / n) * patch.side - z) / length]
      const high = out[(j * n + i) * 4]!
      const [a, b] = [dx * c - dz * s, dx * s + dz * c]
      const far = Math.hypot(dx, dz)
      if (far < nearest) [nearest, under] = [far, high]
      if (far > 1) off = Math.max(off, -high)
      const deep = Math.max(0, -high)
      across += a * deep
      along += b * deep
      weight += deep
      if (Math.abs(a) < 0.15) {
        if (b > 0.5 && b < 0.8) toe = Math.max(toe, high)
        if (b < -0.5 && b > -0.8) heel = Math.max(heel, high)
      }
    }
  return { under, across: across / weight, along: along / weight, pushed: toe - heel, off }
}
/** The square round a foot, not the same to both sides: a map turned over or round would be read elsewhere. */
export const round = ([x, z]: Foot): Patch => ({ x: x - 0.7, z: z - 0.9, side: 1.5, points: 128 })

/** One foot, by the one and the other, read by nodes. */
function foot(one: Foot) {
  return [false, true].map((nodes) => {
    const renderer = newRenderer(true)
    const { uniforms } = walked(renderer, { steps: [{ feet: [one] }, { frame: { x: 1, z: -1 } }], map: 1024 }, nodes)
    const out = read(renderer, readingNodes(uniforms.prints, round(one)), round(one))
    gone(renderer)
    return printed(out, round(one), one)
  })
}

/**
 * The wet prints of somebody who comes out of a puddle and goes round. `hills`: the ground is not flat; `curve`: the world
 * bends; `age`: seconds gone by then (some fade, some are dry); `into`: into a half-float picture, not onto the canvas;
 * `turns`: drawn by nodes, by GLSL and by nodes again while they lie there; `low`: seen from low down;
 * `higher`: the ground as it is drawn stands so much higher than where they were put (blocks).
 */
export interface Wet {
  hills?: number
  curve?: number
  age?: number
  into?: boolean
  turns?: boolean
  low?: boolean
  higher?: number
}
const [W, H] = [480, 300]

async function wetPrints(by: boolean[], { hills = 0, curve = 0, age = 0, into, low, higher = 0 }: Wet, steps: boolean) {
  const renderer = newRenderer(false)
  renderer.setSize(W, H, false)
  const uniforms = createSceneUniforms()
  uniforms.style.uCurve.value = curve
  uniforms.style.uCurveDir.value.set(0.3, -0.95).normalize()
  uniforms.style.uCurveCenter.value.set(0.4, 0, 0.6)
  const kit = by.includes(true) ? new NodeKit(renderer, uniforms) : null
  let now: NodeKit | null = null
  const lift = (x: number, z: number) => hills * (Math.sin(x * 1.9) * 0.3 + Math.cos(z * 1.4 + 0.5) * 0.35)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x203040)
  const land = new THREE.PlaneGeometry(9, 9, 90, 90).rotateX(-Math.PI / 2)
  const at = land.getAttribute('position')
  for (let i = 0; i < at.count; i++) at.setY(i, lift(at.getX(i), at.getZ(i)) + higher)
  scene.add(new THREE.Mesh(land, stylize(uniforms, new THREE.MeshBasicMaterial({ color: 0xc8b48c }))))
  let puddle = 1
  const kinds = new Set<string>()
  const api = {
    render: {
      three: THREE,
      stylize: (m: THREE.Material) => stylize(uniforms, m),
      nodesFor: (family: string) => (family === 'prints' ? now : null),
      add: (o: THREE.Object3D) => scene.add(o),
      ground: { lift, puddleAt: () => puddle, snowDepth: () => 0 },
    },
    interiors: { outdoors: true },
    events: { on: () => () => {} },
    onDispose: () => {},
  } as unknown as PluginApi
  const wet = new Footprints(api, { wetStay: 10, wetFade: 4, wetSteps: 30 })
  if (steps) {
    wet.step(0, 0, 0, 0)
    puddle = 0
    // (a round, the last steps of it over the first)
    for (let i = 0; i < 26; i++) {
      const a = i * 0.28
      wet.step(Math.sin(a) * 1.5 + 0.2, 0, Math.cos(a) * 1.3 + 0.3, a + Math.PI / 2)
      wet.update(age / 26)
    }
  }
  const camera = new THREE.PerspectiveCamera(40, W / H, 0.1, 200)
  camera.position.set(0.8, low ? 0.9 : 3.6, low ? 4.2 : 3.4)
  camera.lookAt(0.1, 0, 0.2)
  const picture = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType })
  renderer.setRenderTarget(into ? picture : null)
  for (const nodes of by) {
    now = nodes ? kit : null
    wet.update(0)
    for (let i = 0; i < 2; i++) {
      renderer.render(scene, camera)
      await Promise.resolve()
    }
    for (const o of scene.children) if (o instanceof THREE.InstancedMesh) kinds.add((o.material as THREE.Material).type)
  }
  let pixels: Float32Array
  if (into) {
    const half = new Uint16Array(W * H * 4)
    renderer.readRenderTargetPixels(picture, 0, 0, W, H, half)
    pixels = Float32Array.from(half, (n) => THREE.DataUtils.fromHalfFloat(n) * 255)
  } else {
    const gl = renderer.getContext()
    const bytes = new Uint8Array(W * H * 4)
    renderer.render(scene, camera)
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, bytes)
    pixels = Float32Array.from(bytes)
  }
  gone(renderer)
  return { pixels, kinds: [...kinds] }
}

function picture(pixels: Float32Array): string {
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H })
  const [to, data] = [canvas.getContext('2d')!, new ImageData(W, H)]
  for (let y = 0; y < H; y++) data.data.set(pixels.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4)
  for (let i = 3; i < data.data.length; i += 4) data.data[i] = 255
  to.putImageData(data, 0, 0)
  return canvas.toDataURL()
}

/** How far apart the two are (of 255), how much the prints do to the picture at all, and what they were drawn by. */
async function wet(look: Wet) {
  const glsl = await wetPrints([false], look, true)
  const nodes = await wetPrints(look.turns ? [true, false, true] : [true], look, true)
  const bare = await wetPrints([false], look, false)
  return {
    ...between(glsl.pixels, nodes.pixels),
    does: between(glsl.pixels, bare.pixels),
    kinds: [glsl.kinds, nodes.kinds],
    pictures: [picture(glsl.pixels), picture(nodes.pixels)],
  }
}

export type Pages = { map: typeof map; reading: typeof reading; foot: typeof foot; wet: typeof wet }
Object.assign(globalThis, { map, reading, foot, wet })
