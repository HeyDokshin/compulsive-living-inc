/**
 * Many small things, as many draws as a frame of the game has: what the script of a renderer costs, not what the card does. The
 * make-up is that of a real frame (the wood at noon on High, docs/audits/34-webgpu-calls.md): so many draws of the scene and of
 * the sun's map, materials, shaders and full-screen passes. Put on a page by tools/webgpu.mjs, which measures the ways by turns.
 */
import {
  Bone,
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  HalfFloatType,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderChunk,
  ShaderMaterial,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector2,
  WebGLRenderTarget,
  type Material,
  type Texture,
  type WebGLRenderer,
} from 'three'
import { texture, uniform, uv } from 'three/tsl'
import { NodeMaterial, QuadMesh, RenderTarget, type WebGPURenderer } from 'three/webgpu'
import { IslandLambertMaterial, IslandStandardMaterial, stylizeNodes, type NodeStyle } from '../../../src/engine/render/nodes/material'
import { withPcss } from '../../../src/engine/render/pcss'
import type { SceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { stylize } from '../../../src/engine/render/style'
import { measured } from './measured'
import { atNoon, type Way } from './noon'

ShaderChunk.shadowmap_pars_fragment = withPcss(ShaderChunk.shadowmap_pars_fragment)!

interface Crowd {
  way: Way
  width: number
  height: number
  /** How many times the draws of the game's frame. */
  times?: number
  shadows?: boolean
  /** The full-screen passes after the scene. */
  post?: boolean
}
/**
 * Of one frame: the draws of each kind of thing (the ground is one of the plain), their materials and shaders, and how many cast a
 * shadow. A material is on things of one kind only, as in the game: `WebGLRenderer` looks for the shader anew each time it
 * goes from a plain thing to an `InstancedMesh`, and a crowd that mixed them made the renderer of the game 2.7 times as slow.
 */
const FRAME = {
  plain: { draws: 78, materials: 18, shaders: 17, cast: 37 },
  many: { draws: 55, materials: 43, shaders: 18, cast: 26 },
  boned: { draws: 6, materials: 4, shaders: 3, cast: 5 },
}
type Kind = keyof typeof FRAME
const [INSTANCES, BONES] = [50, 24]
/** What is not still: plain things that move, heaps whose places may be written anew, and those of them that are in each frame. */
const [MOVING, LOOSE, WRITTEN] = [11, 23, 6]
/** Of what hangs in the scene: all, what of it is not hidden, and things among that which the camera passes over (`ViewCull`). */
const [OBJECTS, SHOWN, PASSED] = [1517, 721, 294]
const [PASSES, PASS_MATERIALS] = [29, 14]

/** What the game tells its materials, by turns; how far they sway sets the shaders of one kind apart, as in the game. */
const KINDS: { style: NodeStyle; gloss?: boolean; clear?: boolean }[] = [
  { style: { weather: true } },
  { style: { weather: true, roughShade: true } },
  { style: { lamps: 'vertex' } },
  { style: { weather: true, shadeLoops: true } },
  { style: {} },
  { style: { weather: true }, gloss: true },
  { style: {}, gloss: true, clear: true },
]
const SWAY = 0.002

/** `shader`: of all there are; `nth`: for its colour. */
function materialOf(uniforms: SceneUniforms, nodes: boolean, shader: number, nth: number): Material {
  const { style, gloss, clear } = KINDS[shader % KINDS.length]!
  const look = {
    color: ((nth * 7919) % 0x7f7f7f) + 0x404040,
    ...(clear && { transparent: true, opacity: 0.6, depthWrite: false }),
    ...(gloss && { roughness: 0.6 }),
  }
  const told = { ...style, sway: (1 + Math.floor(shader / KINDS.length)) * SWAY }
  if (nodes) return gloss ? stylizeNodes(uniforms, new IslandStandardMaterial(look), told) : stylizeNodes(uniforms, new IslandLambertMaterial(look), told)
  return stylize(uniforms, gloss ? new MeshStandardMaterial(look) : new MeshLambertMaterial(look), told)
}

/** A post on bones, all but the first of them free to turn. */
function boned(material: Material): SkinnedMesh {
  const geometry = new CylinderGeometry(0.2, 0.2, 1, 8, BONES).translate(0, 0.5, 0)
  const at = geometry.getAttribute('position')
  const bone = (i: number) => Math.min(BONES - 1, Math.round(at.getY(i) * BONES))
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(Array.from({ length: at.count }, (_, i) => [bone(i), 0, 0, 0]).flat(), 4))
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(Array.from({ length: at.count }, () => [1, 0, 0, 0]).flat(), 4))
  const mesh = new SkinnedMesh(geometry, material)
  const bones = Array.from({ length: BONES }, () => new Bone())
  bones.forEach((b, i) => {
    if (i) bones[i - 1]!.add(b)
    b.position.y = i ? 1 / BONES : 0
  })
  mesh.add(bones[0]!)
  mesh.bind(new Skeleton(bones))
  return mesh
}

/** The passes after the scene, each from the picture before it into the next: a picture of its own for each but the last two. */
function passes(renderer: WebGLRenderer | WebGPURenderer, old: boolean): (seen: Texture) => void {
  const options = { type: HalfFloatType, depthBuffer: false } as const
  const into = Array.from({ length: PASSES - 2 }, () => (old ? new WebGLRenderTarget(64, 36, options) : new RenderTarget(64, 36, options)))
  const target = (i: number) => into[i % into.length]!
  const draw = (i: number, now: () => void) => {
    ;(renderer as WebGLRenderer).setRenderTarget(target(i) as WebGLRenderTarget)
    now()
  }
  if (old) {
    const materials = Array.from(
      { length: PASS_MATERIALS },
      (_, i) =>
        new ShaderMaterial({
          uniforms: {
            uSeen: { value: null },
            uShare: { value: 0.99 },
            uStep: { value: new Vector2(1 / 64, 1 / 36) },
          },
          vertexShader: 'varying vec2 vAt; void main() { vAt = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
          fragmentShader: `varying vec2 vAt; uniform sampler2D uSeen; uniform float uShare; uniform vec2 uStep;
            void main() { gl_FragColor = texture2D(uSeen, vAt + uStep * ${i}.0 * 0.01) * uShare; }`,
          depthTest: false,
          depthWrite: false,
        }),
    )
    const sheet = new BufferGeometry()
    sheet.setAttribute('position', new Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3))
    sheet.setAttribute('uv', new Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2))
    const [scene, camera, mesh] = [new Scene(), new OrthographicCamera(-1, 1, 1, -1, 0, 1), new Mesh<BufferGeometry, ShaderMaterial>(sheet)]
    mesh.frustumCulled = false
    scene.add(mesh)
    return (seen) => {
      for (let i = 0; i < PASSES; i++) {
        mesh.material = materials[i % PASS_MATERIALS]!
        mesh.material.uniforms.uSeen!.value = i ? target(i - 1).texture : seen
        draw(i, () => renderer.render(scene, camera))
      }
    }
  }
  const quads = Array.from({ length: PASS_MATERIALS }, (_, i) => {
    const from = texture(target(0).texture)
    const material = new NodeMaterial()
    material.fragmentNode = from.sample(uv().add(uniform(new Vector2(1 / 64, -1 / 36)).mul(i * 0.01))).mul(uniform(0.99))
    material.depthTest = material.depthWrite = false
    return { quad: new QuadMesh(material), from }
  })
  return (seen) => {
    for (let i = 0; i < PASSES; i++) {
      const { quad, from } = quads[i % PASS_MATERIALS]!
      from.value = i ? target(i - 1).texture : seen
      draw(i, () => quad.render(renderer as WebGPURenderer))
    }
  }
}

async function start({ way, width, height, times = 1, shadows = true, post = true }: Crowd) {
  const { renderer, scene, uniforms } = await atNoon(way, width, height, shadows)
  const count = (n: number) => Math.round(n * times)
  let shaders = 0
  const dressed = {} as Record<Kind, Material[]>
  for (const [kind, { materials, shaders: of }] of Object.entries(FRAME)) {
    dressed[kind as Kind] = Array.from({ length: count(materials) }, (_, i) => materialOf(uniforms, way !== 'glsl', shaders + (i % of), i))
    shaders += of
  }
  const ground = new Mesh(new PlaneGeometry(40, 40).rotateX(-Math.PI / 2), dressed.plain[4])
  ground.receiveShadow = true
  // (the first of all that is shaded, or WebGL2 would put its half-done picture away for the sun's map: see land.ts)
  ground.renderOrder = -1
  scene.add(ground)

  const all = count(FRAME.plain.draws) - 1 + count(FRAME.many.draws) + count(FRAME.boned.draws)
  const side = Math.ceil(Math.sqrt(all))
  let nth = 0
  const box = () => new BoxGeometry(0.4, 0.5 + (nth % 5) * 0.15, 0.4).translate(0, 0.4, 0)
  const make: Record<Kind, (material: Material) => Mesh> = {
    plain: (material) => new Mesh(box(), material),
    many: (material) => {
      const mesh = new InstancedMesh(box().scale(0.3, 1, 0.3), material, INSTANCES)
      for (let k = 0; k < INSTANCES; k++) mesh.setMatrixAt(k, new Matrix4().makeTranslation(((k % 10) - 5) * 0.14, 0, (Math.floor(k / 10) - 2) * 0.2))
      return mesh
    },
    boned,
  }
  const put = (kind: Kind, draws: number) =>
    Array.from({ length: draws }, (_, i) => {
      const mesh = make[kind](dressed[kind][i % dressed[kind].length]!)
      mesh.position.set(((nth % side) / side - 0.5) * 14, 0, (Math.floor(nth / side) / side - 0.5) * 12)
      mesh.castShadow = i < count(FRAME[kind].cast)
      mesh.receiveShadow = true
      scene.add(mesh)
      nth++
      return mesh
    })
  const moving = put('plain', count(FRAME.plain.draws) - 1).slice(0, count(MOVING))
  const loose = (put('many', count(FRAME.many.draws)) as InstancedMesh[]).slice(0, count(LOOSE))
  for (const mesh of loose) mesh.instanceMatrix.setUsage(DynamicDrawUsage)
  const written = loose.slice(0, count(WRITTEN))
  const walking = put('boned', count(FRAME.boned.draws)) as SkinnedMesh[]
  for (let i = 0; i < count(PASSED); i++) {
    const passed = new Mesh(ground.geometry, dressed.plain[i % dressed.plain.length])
    passed.layers.set(1)
    scene.add(passed)
  }
  const empty = (n: number, visible: boolean) => {
    for (let i = 0; i < n; i++) scene.add(Object.assign(new Group(), { visible }))
  }
  empty(Math.max(0, count(SHOWN - PASSED) - all - walking.length * BONES), true)
  empty(count(OBJECTS - SHOWN), false)

  const camera = new PerspectiveCamera(32, width / height, 1, 200)
  camera.position.set(0, 13, 20)
  camera.lookAt(0, 0, 0)
  const move = (time: number) => {
    uniforms.style.uTime.value = time
    for (const mesh of moving) mesh.rotation.y = time
    for (const { instanceMatrix } of written) instanceMatrix.needsUpdate = true
    for (const { skeleton } of walking) for (let i = 1; i < BONES; i++) skeleton.bones[i]!.rotation.z = Math.sin(time * 2) * 0.03
  }
  return measured(renderer, scene, camera, [width, height], move, post ? passes(renderer, way === 'glsl' || way === 'nodes') : undefined)
}

Object.assign(globalThis, { start })
