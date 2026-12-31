/**
 * The prints of feet in the snow as a map of heights round the camera, which the ground's shader reads (`ground/snow.ts`).
 * A new print is drawn over what is there; the whole map is drawn anew only when the camera has gone on or the prints
 * have filled up a little. The prints themselves are a ring of numbers (`printRing.ts`): nothing is made per step.
 */
import {
  AddEquation,
  Color,
  CustomBlending,
  DynamicDrawUsage,
  HalfFloatType,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  LinearFilter,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  OrthographicCamera,
  PlaneGeometry,
  RGFormat,
  ShaderMaterial,
  Uniform,
  Vector3,
  WebGLRenderTarget,
  type Material,
  type Texture,
  type WebGLRenderer,
} from 'three'
import type { EngineConfig } from '../engineConfig'
import { PRINT_FRAGMENT, PRINT_VERTEX } from './ground/prints'
import { DRAWN, placeWindow, PrintRing, type PrintWindow } from './printRing'
import { named } from './renderStats'
import type { SceneUniforms } from './SceneUniforms'

/** The map is drawn anew once the prints have filled up by this much. */
const FILLED = 1 / 48
/** …or, the ring being full, this many of the oldest have gone. */
const GONE = 6
/** Texels to a block from which the bars of a sole are drawn, and in full. */
const BARS = [36, 72] as const
/** The snow gone for so long (s), what was pressed into it is forgotten. */
const BARE = 4

/** Each print over those before it: what it covers is as it leaves it. */
export const PRINT_BLEND = {
  depthTest: false,
  depthWrite: false,
  transparent: true,
  blending: CustomBlending,
  blendEquation: AddEquation,
  blendSrc: OneFactor,
  blendDst: OneMinusSrcAlphaFactor,
} as const

export const createPrintUniforms = () => ({
  uPrints: { value: null as Texture | null },
  uPrintsAt: { value: [0, 0, 0, 1] as [number, number, number, number] },
  uPrintsDeep: { value: 0 },
})

/** What the map of prints is drawn by: the window (its corner and its side), how high the rims stand, how plain the bars of a sole are. */
export interface PrintLook {
  uWindow: { value: Vector3 }
  uRim: { value: number }
  uTread: { value: number }
}
/** The same material as here made of nodes, while it is so (`NodeMaterials`; null: by GLSL). */
export interface PrintNodes {
  readonly prints: { printNodes(look: PrintLook): Material } | null
}

export class SnowPrints {
  private look!: EngineConfig['render']['terrain']['prints']
  private ring!: PrintRing
  private target: WebGLRenderTarget | null = null
  private readonly window: PrintWindow = { x: 0, z: 0, span: 0 }
  private mesh: Mesh<InstancedBufferGeometry, Material> | null = null
  private buffer!: InstancedInterleavedBuffer
  private readonly camera = new OrthographicCamera()
  private readonly by = { uWindow: new Uniform(new Vector3()), uRim: new Uniform(0), uTread: new Uniform(0) }
  private readonly glsl = new ShaderMaterial({
    uniforms: this.by,
    vertexShader: PRINT_VERTEX,
    fragmentShader: PRINT_FRAGMENT,
    ...PRINT_BLEND,
  })
  private material: Material = this.glsl
  private family: PrintNodes | null = null
  /** What of it the material is made by. */
  private nodes: PrintNodes['prints'] = null
  private readonly clear = new Color()
  /** How hard it snows now (0…1). */
  snowfall = 0
  /** What the map shows: the prints made by then, the first of them that was new, the snow fallen. */
  private drawn = -1
  private whole = 0
  private filled = 0
  private snow = -1
  private bare = 0

  constructor(private readonly uniforms: Pick<SceneUniforms, 'snow' | 'prints' | 'waterLight'>) {}

  configure(look: EngineConfig['render']['terrain']['prints'], family: PrintNodes | null): void {
    this.family = family
    if (this.ring?.room !== look.most) this.ring = new PrintRing(look.most, Math.ceil(look.most / 8))
    if (this.target && this.target.width !== look.map) this.release()
    this.look = look
    this.by.uRim.value = look.rim
    this.uniforms.prints.uPrintsDeep.value = look.deep ? 1 : 0
    this.drawn = -1
  }

  /** A foot comes down on snow so deep, its middle at (x, z), facing `yaw`; `side`: -1 the left one, 1 the right. */
  press(x: number, z: number, yaw: number, length: number, side: number, snow: number): void {
    this.ring.press(x, z, yaw, length, length * this.look.width, side, Math.min(this.look.depth, snow * this.look.share))
  }

  /** How far a foot sinks into snow so deep. */
  sink(snow: number): number {
    return Math.min(this.look.sink, snow * this.look.share)
  }

  forget(): void {
    this.ring.clear()
    this.uniforms.prints.uPrintsAt.value[2] = 0
    this.drawn = -1
  }

  /** Before the picture, under the open sky: the camera over (x, z) sees `reach` blocks round it. */
  update(renderer: WebGLRenderer, dt: number, x: number, z: number, reach: number): void {
    const { ring, look } = this
    if (this.nodes !== (this.family?.prints ?? null)) this.drawBy(this.family?.prints ?? null)
    const at = this.uniforms.prints.uPrintsAt.value
    if (!ring.count) return void (at[2] = 0)
    const snow = this.uniforms.snow.uSnow.value
    if (snow <= 0) {
      at[2] = 0
      if ((this.bare += dt) > BARE) this.forget()
      return
    }
    this.bare = 0
    // new snow, the rain and the thaw all level them
    const falling = Math.max(this.snowfall, this.uniforms.waterLight.uRain.value)
    if (this.snow >= 0) ring.fill(Math.abs(snow - this.snow) * look.change + dt * (Math.min(1, falling) / look.fill + 1 / look.stay))
    this.snow = snow

    const moved = placeWindow(this.window, x, z, reach, look.span)
    const all = moved || this.drawn < 0 || ring.snow - this.filled > FILLED || (ring.crowded && ring.count - this.whole >= GONE)
    if (all || ring.count !== this.drawn) this.draw(renderer, all)
    const w = this.window
    at[0] = w.x
    at[1] = w.z
    at[2] = ring.count ? w.span : 0
    at[3] = look.map
  }

  /** Another material, the same prints: the map is drawn anew from the ring, by it alone. */
  private drawBy(nodes: PrintNodes['prints']): void {
    this.nodes = nodes
    if (this.material !== this.glsl) this.material.dispose()
    this.material = nodes?.printNodes(this.by) ?? this.glsl
    if (this.mesh) this.mesh.material = this.material
    this.drawn = -1
  }

  private draw(renderer: WebGLRenderer, all: boolean): void {
    const { ring, window: w } = this
    this.target ??= named(
      new WebGLRenderTarget(this.look.map, this.look.map, {
        type: HalfFloatType,
        format: RGFormat,
        depthBuffer: false,
        minFilter: LinearFilter,
        magFilter: LinearFilter,
      }),
      'snow.prints',
    )
    this.uniforms.prints.uPrints.value = this.target.texture
    const mesh = this.meshOf()
    const half = w.span / 2
    const n = ring.write(this.buffer.array as Float32Array, all ? 0 : this.drawn, w.x + half, w.z + half, half)
    this.buffer.clearUpdateRanges()
    this.buffer.addUpdateRange(0, n * DRAWN)
    this.buffer.needsUpdate = true
    mesh.geometry.instanceCount = n
    this.by.uWindow.value.set(w.x, w.z, w.span)
    const fine = (this.look.map / w.span - BARS[0]) / (BARS[1] - BARS[0])
    this.by.uTread.value = Math.max(0, Math.min(1, fine))

    const was = renderer.getRenderTarget()
    const auto = renderer.autoClear
    renderer.autoClear = false
    renderer.setRenderTarget(this.target)
    if (all) {
      renderer.getClearColor(this.clear)
      const alpha = renderer.getClearAlpha()
      renderer.setClearColor(0, 0)
      renderer.clear(true, false, false)
      renderer.setClearColor(this.clear, alpha)
      this.whole = ring.count
      this.filled = ring.snow
    }
    if (n) renderer.render(mesh, this.camera)
    renderer.setRenderTarget(was)
    renderer.autoClear = auto
    this.drawn = ring.count
  }

  private meshOf(): Mesh<InstancedBufferGeometry, Material> {
    if (this.mesh && this.buffer.count === this.ring.room) return this.mesh
    this.mesh?.geometry.dispose()
    const quad = new PlaneGeometry(1, 1)
    const geometry = new InstancedBufferGeometry()
    geometry.index = quad.index
    geometry.setAttribute('position', quad.getAttribute('position'))
    this.buffer = new InstancedInterleavedBuffer(new Float32Array(this.ring.room * DRAWN), DRAWN)
    this.buffer.setUsage(DynamicDrawUsage)
    geometry.setAttribute('place', new InterleavedBufferAttribute(this.buffer, 4, 0))
    geometry.setAttribute('turn', new InterleavedBufferAttribute(this.buffer, 4, 4))
    this.mesh = new Mesh(geometry, this.material)
    this.mesh.frustumCulled = false
    return this.mesh
  }

  private release(): void {
    this.target?.dispose()
    this.target = null
    this.uniforms.prints.uPrints.value = null
    this.uniforms.prints.uPrintsAt.value[2] = 0
    this.drawn = -1
  }

  dispose(): void {
    this.release()
    this.mesh?.geometry.dispose()
    this.material.dispose()
    this.glsl.dispose()
  }
}
