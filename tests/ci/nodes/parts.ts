/**
 * Small pieces of the shaders by themselves, put on a page by ../nodes-parts.e2e.ts: what the function of the game's code
 * says, what its GLSL says and what its nodes say, number by number; and the bevel of voxels, drawn with the one and the other.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  FloatType,
  FrontSide,
  GLSL3,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  NearestFilter,
  NoBlending,
  PerspectiveCamera,
  Points,
  Quaternion,
  RawShaderMaterial,
  Scene,
  Uint8BufferAttribute,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
  type Material,
} from 'three'
import { attribute, positionGeometry, varying, vec4 } from 'three/tsl'
import { NodeMaterial, type Node } from 'three/webgpu'
import { buildVoxelGeometry, voxelIndex, type VoxelModel } from '../../../src/engine/models/voxelModel'
import { createGlowUniforms } from '../../../src/engine/render/glow'
import { LIT_GLSL, LIT_ZONES, litAt as litAtOf } from '../../../src/engine/render/litZones'
import { microWidth } from '../../../src/engine/render/microBevel'
import { NodesBridge } from '../../../src/engine/render/nodes/bridge'
import { litAt } from '../../../src/engine/render/nodes/litZones'
import { IslandLambertMaterial, stylizeNodes } from '../../../src/engine/render/nodes/material'
import { sheenCloth, sheenForm, sheenFormOf, sheenFuzz, sheenGlaze, sheenHighlight } from '../../../src/engine/render/nodes/sheen'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { clothShare, formShade, FULL_SUN, fuzz, glazeShare, highlight, NO_SUN, SHEEN_GLSL, SUN_LUMA } from '../../../src/engine/render/sheen'
import { stylize } from '../../../src/engine/render/style'

export type Four = [number, number, number, number]
type V4 = Node<'vec4'>

/** `a` and `b`: eight numbers a point is given; what each way makes of them, four numbers. */
export interface Piece {
  given: Four[][]
  code(a: Four, b: Four): Four
  decls: string
  glsl: string
  nodes(a: V4, b: V4): V4
  /** Worked out at the corner and not in the pixel. */
  corner?: boolean
  uniforms?: Record<string, { value: unknown }>
  /** Done before the shader is made, and when it is made already. */
  first?(): void
  later?(): void
}

const GLOSS = [0, 0.01, 0.0199, 0.0201, 0.03, 0.045, 0.069, 0.08, 0.12, 0.36, 0.55, 0.77, 0.8, 0.85, 0.89, 0.95, 1]
const NDH = [-0.4, 0, 0.3, 0.7, 0.9, 0.95, 0.97, 0.983, 0.985, 0.987, 0.989, 0.991, 0.997, 1]
const NDL = [-1, -0.3, -0.19, -0.04, 0, 0.05, 0.12, 0.19, 0.4, 0.69, 0.8, 1]
const NDV = [-0.2, 0, 0.1, 0.35, 0.6, 0.9, 1]
const PART = [0, 0.2, 0.5, 1, 1.3]

/** Every gloss with every highlight and every side of the sun; the rest goes round beside them. */
const answers = (): Four[][] => {
  const all: Four[][] = []
  for (const gloss of GLOSS)
    for (const ndh of NDH)
      for (const ndl of NDL) {
        const i = all.length
        all.push([
          [gloss, ndh, ndl, NDV[i % NDV.length]!],
          [PART[i % PART.length]!, PART[(i * 3) % PART.length]! * 1.4, 0.1 + (i % 9) / 10, i % 11],
        ])
      }
  return all
}
/** The sun a point gets and the sun there is, of its own colours, by one number of the point; and no sun at all. */
const SUN: Four = [1.2, 0.9, 0.6, 0]
const by = (b: Four) => (b[3] < 1 ? 0 : b[1])

/** Houses over each other and apart, more than are dimmed; the last of them wide, to be seen if it is counted. */
const houses = (seed: number) => {
  const all = new Float32Array(LIT_ZONES * 4)
  for (let i = 0; i < LIT_ZONES; i++)
    all.set(
      [((i * 7 + seed) % 13) * 1.7 - 9.03, ((i * 5 + seed) % 11) * 1.9 - 8.07, i === LIT_ZONES - 1 ? 9 : 1.3 + (i % 4) * 0.9, ((i * 3 + seed) % 10) / 10],
      i * 4,
    )
  return all
}
const spots = (): Four[][] =>
  Array.from({ length: 2500 }, (_, i) => [
    [(i % 50) * 0.43 - 10.61, Math.floor(i / 50) * 0.41 - 10.17, 0, 0],
    [0, 0, 0, 0],
  ])

const glow = createGlowUniforms()
/** (put in their place once the shader is made, with another list) */
const dimmed = (count: number, seed: number): Piece => ({
  given: spots(),
  code: (a) => [litAtOf(glow.uLitZone.value, count, a[0], a[1]), 0, 0, 0],
  decls: LIT_GLSL,
  glsl: 'vec4(litAt(a.xy), 0.0, 0.0, 0.0)',
  nodes: (a) => vec4(litAt(glow, a.xy), 0, 0, 0),
  corner: true,
  uniforms: glow,
  first() {
    glow.uLitZone.value = houses(8)
    glow.uLitZones.value = 2
  },
  later() {
    glow.uLitZone.value = houses(seed)
    glow.uLitZones.value = count
  },
})

const PIECES: Record<string, () => Piece> = {
  'cloth, glaze, highlight, nap': () => ({
    given: answers(),
    code: ([gloss, ndh, ndl, ndv]) => [clothShare(gloss), glazeShare(gloss), highlight(gloss, ndh, ndl), fuzz(gloss, ndv, ndl)],
    decls: SHEEN_GLSL,
    glsl: 'vec4(sheenCloth(a.x), sheenGlaze(a.x), sheenHighlight(a.x, a.y, a.z), sheenFuzz(a.x, a.w, a.z))',
    nodes: (a) => vec4(sheenCloth(a.x), sheenGlaze(a.x), sheenHighlight(a.x, a.y, a.z), sheenFuzz(a.x, a.w, a.z)),
  }),
  'the shade of a form': () => ({
    given: answers().map(([a, b]) => [a!, [b![0], b![1], b![2], by(b!)]]),
    code: (a, b) => {
      const all = b[3] * (SUN[0] * SUN_LUMA[0] + SUN[1] * SUN_LUMA[1] + SUN[2] * SUN_LUMA[2])
      return [formShade(a[2], b[0], b[1], b[2]), formShade(a[2], all > NO_SUN ? b[0] : 1, all / FULL_SUN, b[2]), 0, 0]
    },
    decls: SHEEN_GLSL,
    glsl: `vec4(sheenForm(a.z, b.x, b.y, b.z), sheenFormOf(a.z, vec3(${SUN.slice(0, 3)}) * b.w * b.x, vec3(${SUN.slice(0, 3)}) * b.w, b.z), 0.0, 0.0)`,
    nodes: (a, b) => {
      const full = vec4(...SUN).xyz.mul(b.w)
      return vec4(sheenForm(a.z, b.x, b.y, b.z), sheenFormOf(a.z, full.mul(b.x), full, b.z), 0, 0)
    },
  }),
  'no dimmed house': () => dimmed(0, 1),
  'one dimmed house': () => dimmed(1, 1),
  'five of the places taken': () => dimmed(5, 2),
  'all the places taken': () => dimmed(LIT_ZONES, 3),
}

const target = (w: number, h: number) =>
  new WebGLRenderTarget(w, h, { type: FloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false })

/** A point for each set of numbers, a pixel for each point. */
export function drawn(piece: Omit<Piece, 'code'>, nodes: boolean): Float32Array {
  const { given, corner = false } = piece
  const w = 64
  const h = Math.ceil(given.length / w)
  const geometry = new BufferGeometry()
  const at = new Float32Array(given.length * 3)
  for (let i = 0; i < given.length; i++) at.set([(((i % w) + 0.5) / w) * 2 - 1, ((Math.floor(i / w) + 0.5) / h) * 2 - 1, 0], i * 3)
  geometry.setAttribute('position', new BufferAttribute(at, 3))
  for (const [k, name] of ['a', 'b'].entries()) geometry.setAttribute(name, new BufferAttribute(Float32Array.from(given.flatMap((g) => g[k]!)), 4))
  const renderer = new WebGLRenderer({ antialias: false })
  let material: Material
  if (nodes) {
    new NodesBridge(renderer).install()
    const made = new NodeMaterial()
    const [a, b] = ['a', 'b'].map((name) => attribute(name, 'vec4') as unknown as V4)
    const says = piece.nodes(a!, b!)
    made.vertexNode = vec4(positionGeometry.xy, 0, 1)
    made.fragmentNode = corner ? (varying(says) as unknown as V4) : says
    material = made
  } else
    material = new RawShaderMaterial({
      glslVersion: GLSL3,
      uniforms: piece.uniforms ?? {},
      vertexShader: `precision highp float; precision highp int;
in vec3 position; in vec4 a; in vec4 b; out vec4 vA; out vec4 vB; out vec4 said;
${corner ? piece.decls : ''}
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); gl_PointSize = 1.0; vA = a; vB = b; said = ${corner ? piece.glsl : 'vec4(0.0)'}; }`,
      fragmentShader: `precision highp float; precision highp int;
in vec4 vA; in vec4 vB; in vec4 said; out vec4 color;
${corner ? '' : piece.decls}
void main() { vec4 a = vA; vec4 b = vB; color = ${corner ? 'said' : piece.glsl}; }`,
    })
  Object.assign(material, { depthTest: false, depthWrite: false, blending: NoBlending })
  const points = new Points(geometry, material)
  points.frustumCulled = false
  const [scene, camera, picture] = [new Scene().add(points), new PerspectiveCamera(), target(w, h)]
  renderer.setRenderTarget(picture)
  piece.first?.()
  renderer.render(scene, camera)
  piece.later?.()
  renderer.render(scene, camera)
  const out = new Float32Array(w * h * 4)
  renderer.readRenderTargetPixels(picture, 0, 0, w, h, out)
  renderer.dispose()
  renderer.forceContextLoss()
  return out.subarray(0, given.length * 4)
}

/** How far the furthest number of the two shaders is from the code's, of the nodes from the GLSL, and how far apart the code's own numbers are. */
function say(name: string): { glsl: number; nodes: number; between: number; range: number[] } {
  const piece = PIECES[name]!()
  const [glsl, nodes] = [drawn(piece, false), drawn(piece, true)]
  const most = { glsl: 0, nodes: 0, between: 0 }
  const [least, greatest] = [
    [9, 9, 9, 9],
    [-9, -9, -9, -9],
  ]
  // (what is not a number is as far off as can be)
  const apart = (x: number, y: number) => (Number.isFinite(x) && Number.isFinite(y) ? Math.abs(x - y) : Infinity)
  for (let i = 0; i < piece.given.length; i++) {
    const [a, b] = piece.given[i]!.map((four) => [...Float32Array.from(four)] as Four)
    for (const [k, x] of piece.code(a!, b!).entries()) {
      const [g, n] = [glsl[i * 4 + k]!, nodes[i * 4 + k]!]
      most.glsl = Math.max(most.glsl, apart(g, x))
      most.nodes = Math.max(most.nodes, apart(n, x))
      most.between = Math.max(most.between, apart(g, n))
      least[k] = Math.min(least[k]!, x)
      greatest[k] = Math.max(greatest[k]!, x)
    }
  }
  return { ...most, range: greatest.map((x, k) => x - least[k]!) }
}

/**
 * A voxel thing in the sun. `far`: how far the camera is, `width`: of the bevel (voxels), `later`: another width afterwards, by the
 * same shader; `many`: scaled and turned instances; `curve`: how the world bends; `both`: seen from within as well; `facets`: by facets.
 */
export interface Bevel {
  far: number
  width: number
  later?: number
  many?: boolean
  curve?: number
  both?: boolean
  facets?: boolean
}
const [W, H] = [480, 300]

/** A step, a tower and a ledge: outer edges, inner corners, and edges shared in part. */
function thing(): BufferGeometry {
  const model: VoxelModel = { size: [5, 5, 4], voxels: new Uint8Array(100), colors: ['#000', '#fff'] }
  const put = (x: number, y: number, z: number) => void (model.voxels[voxelIndex(model, x, y, z)] = 1)
  for (let x = 0; x < 5; x++) for (let z = 0; z < 4; z++) put(x, 0, z)
  for (let y = 1; y < 5; y++) put(1, y, 1)
  for (let x = 2; x < 4; x++) put(x, 3, 1)
  const { position, normal, index, rimDistance } = buildVoxelGeometry(model, [2.5, 0, 2], Infinity, true)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(Float32Array.from(position), 3))
  geometry.setAttribute('normal', new BufferAttribute(Float32Array.from(normal), 3))
  geometry.setAttribute('rimDistance', new Uint8BufferAttribute(rimDistance!, 4))
  geometry.setIndex(index)
  return geometry
}

/** What of its faces looks to −x, −y or −z: the camera stands on the other side of all of them, and sees their backs. */
function inside(geometry: BufferGeometry): number[] {
  const normal = geometry.getAttribute('normal')
  return [...geometry.index!.array].filter((i) => normal.getX(i) + normal.getY(i) + normal.getZ(i) < 0)
}

function pictured(nodes: boolean, { far, width, later, many = false, curve = 0, both = false, facets = false }: Bevel): Uint8Array {
  const renderer = new WebGLRenderer({ antialias: false })
  renderer.setSize(W, H, false)
  if (nodes) new NodesBridge(renderer).install()
  const uniforms = createSceneUniforms()
  uniforms.style.uCurve.value = curve
  uniforms.style.uCurveDir.value.set(0.3, -0.95).normalize()
  const look = { color: 0xbb9977, side: both ? DoubleSide : FrontSide, flatShading: facets }
  const material = nodes ? new IslandLambertMaterial(look) : new MeshLambertMaterial(look)
  material.userData.microBevel = true
  if (material instanceof IslandLambertMaterial) stylizeNodes(uniforms, material)
  else stylize(uniforms, material)
  const geometry = thing()
  // (from within: the faces towards the camera taken away)
  if (both) geometry.setIndex(inside(geometry))
  const mesh = many ? new InstancedMesh(geometry, material, 12) : new Mesh(geometry, material)
  if (mesh instanceof InstancedMesh)
    for (let i = 0; i < mesh.count; i++) {
      const [at, turn] = [new Vector3((i % 4) * 6 - 9, 0, Math.floor(i / 4) * 6 - 6), new Quaternion().setFromAxisAngle(new Vector3(0.2, 1, 0).normalize(), i)]
      mesh.setMatrixAt(i, new Matrix4().compose(at, turn, new Vector3(0.6 + (i % 3) * 0.4, 0.5 + (i % 5) * 0.3, 0.8 + (i % 2) * 0.5)))
    }
  const scene = new Scene()
  scene.background = new Color(0x203040)
  const sun = new DirectionalLight(0xffffff, 2.5)
  sun.position.set(6, 9, 4)
  scene.add(sun, new HemisphereLight(0xffffff, 0x667755, 0.6), mesh)
  const camera = new PerspectiveCamera(32, W / H, 0.1, 400)
  camera.position.set(0.5, 0.62, 0.75).multiplyScalar(far)
  camera.lookAt(0, 1.5, 0)
  microWidth.value = width
  renderer.render(scene, camera)
  if (later !== undefined) microWidth.value = later
  renderer.render(scene, camera)
  const out = new Uint8Array(W * H * 4)
  const gl = renderer.getContext()
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, out)
  renderer.dispose()
  renderer.forceContextLoss()
  return out
}

function show(pixels: Uint8Array): string {
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H })
  const [to, data] = [canvas.getContext('2d')!, new ImageData(W, H)]
  for (let y = 0; y < H; y++) data.data.set(pixels.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4)
  to.putImageData(data, 0, 0)
  return canvas.toDataURL()
}

const apart = (a: Uint8Array, b: Uint8Array) => {
  let [sum, far] = [0, 0]
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i]! - b[i]!)
    sum += d
    if (d > 2) far++
  }
  return { mean: sum / a.length, far }
}

/** How far apart the two are (of 255; the mean, and how many numbers are more than 2 apart), and how much the bevel does to the GLSL one at all. */
function bevel(look: Bevel): { mean: number; far: number; does: number; pictures: string[] } {
  const [glsl, nodes, none] = [pictured(false, look), pictured(true, look), pictured(false, { ...look, width: 0, later: 0 })]
  return { ...apart(glsl, nodes), does: apart(glsl, none).mean, pictures: [show(glsl), show(nodes)] }
}

Object.assign(globalThis, { say, bevel })
