import {
  abs,
  cameraWorldMatrix,
  clearcoatNormalView,
  clearcoatRoughness,
  float,
  If,
  materialEnvIntensity,
  max,
  min,
  mix,
  normalView,
  normalWorld,
  positionViewDirection,
  positionWorld,
  roughness,
  step,
  vec3,
} from 'three/tsl'
import { CubeTexture, type Texture } from 'three'
import { LightingNode, PMREMGenerator, PMREMNode, type Node, type WebGPURenderer, type NodeBuilder } from 'three/webgpu'
import type { ProbeUniforms } from '../RoomReflections'
import { floatOf, vec3Of } from './uniforms'

type V3 = Node<'vec3'>
/** Who draws, and what: the builder of a shader and the frame of a picture both tell it. */
interface Drawn {
  renderer: { isRenderer?: boolean; properties: { get(of: object): { envMap?: Texture | null } } }
  material: { envMap?: Texture | null }
}
const Blurred = PMREMNode as unknown as new (
  value: Texture,
  way: Node,
  level: Node,
) => {
  value: Texture
  updateType: string
  updateBeforeType: string
  _generator: PMREMGenerator | null
  updateBefore(frame: Drawn): void
}

/**
 * The picture a material mirrors, blurred by how rough it is. `WebGLRenderer` makes the blurred copies itself, for the GLSL
 * materials and for ours alike: they are taken from it, or each room would be blurred twice, and
 * a room pictured anew would go unseen (three's bridge asks for them only as it makes a shader).
 */
class Mirrored extends Blurred {
  static get type(): string {
    return 'Mirrored'
  }
  constructor(way: V3, level: Node<'float'>) {
    super(NOTHING, way, level)
    this.updateType = this.updateBeforeType = 'object'
  }
  override updateBefore(frame: Drawn): void {
    const { renderer, material } = frame
    const picture = renderer.isRenderer ? material.envMap : renderer.properties.get(material).envMap
    if (!picture) return
    if (picture !== this.value) this.value = picture
    // (three has every such node make one, and lets go of none: the new renderer blurs with it, the old one needs none)
    if (renderer.isRenderer) this._generator = blurOf(renderer)
    super.updateBefore(frame)
  }
  update(frame: Drawn): void {
    this.updateBefore(frame)
  }
}
const NOTHING = new CubeTexture()
const blurs = new WeakMap<object, PMREMGenerator>()
function blurOf(renderer: object): PMREMGenerator {
  let blur = blurs.get(renderer)
  if (!blur) blurs.set(renderer, (blur = new PMREMGenerator(renderer as WebGPURenderer)))
  return blur
}

/** The picture was taken from the room's middle: follow the ray to the wall it hits and look towards that point (`probeProject` in RoomReflections.ts). */
function inRoom({ uProbeOn, uProbeMin, uProbeMax, uProbePos }: ProbeUniforms['uniforms'], ray: V3): V3 {
  const way = ray.toVar()
  If(floatOf(uProbeOn).greaterThanEqual(0.5), () => {
    const d = mix(vec3(-1), vec3(1), step(0, way))
      .mul(max(abs(way), vec3(1e-4)))
      .toVar()
    const far = mix(vec3Of(uProbeMin), vec3Of(uProbeMax), step(0, d)).sub(positionWorld).div(d).toVar()
    const t = max(0, min(min(far.x, far.y), far.z))
    const to = positionWorld.add(way.mul(t)).sub(vec3Of(uProbePos)).toVar()
    If(to.dot(to).greaterThan(1e-8), () => void way.assign(to.normalize()))
  })
  return way
}

/**
 * What a glossy material mirrors: its `envMap`. With `probe` that is the room it stands in, seen from there, and
 * lights it evenly by `uProbeDiffuse` only (RoomReflections.ts); without, a sky, far off on all sides.
 */
export class Reflections extends LightingNode {
  static get type(): string {
    return 'Reflections'
  }
  constructor(private readonly probe: ProbeUniforms | null) {
    super()
  }

  private seen(normal: V3, rough: Node<'float'>): V3 {
    // (the rougher, the more of it comes from straight ahead, as in three's own)
    const ray = mix(positionViewDirection.negate().reflect(normal), normal, rough.pow(4)).normalize().transformDirection(cameraWorldMatrix) as V3
    return this.picture(this.probe ? inRoom(this.probe.uniforms, ray) : ray, rough)
  }
  private picture(way: V3, level: Node<'float'>): V3 {
    return (new Mirrored(way, level) as unknown as V3).mul(materialEnvIntensity) as unknown as V3
  }

  override setup(builder: NodeBuilder): null {
    const { radiance, iblIrradiance, lightingModel } = builder.context as unknown as {
      radiance: V3
      iblIrradiance: V3
      lightingModel: { clearcoatRadiance: V3 | null }
    }
    radiance.addAssign(this.seen(normalView, roughness))
    const even = this.probe ? floatOf(this.probe.uniforms.uProbeDiffuse) : float(1)
    iblIrradiance.addAssign(this.picture(normalWorld, float(1)).mul(Math.PI).mul(even))
    lightingModel.clearcoatRadiance?.addAssign(this.seen(clearcoatNormalView as unknown as V3, clearcoatRoughness))
    return null
  }
}
