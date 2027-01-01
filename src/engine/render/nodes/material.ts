import {
  clearcoat,
  clearcoatNormalView,
  diffuseColor,
  emissive,
  F_Schlick,
  faceDirection,
  float,
  Fn,
  frontFacing,
  instanceColor,
  mat3,
  modelWorldMatrix,
  negateOnBackSide,
  normalLocal,
  normalViewGeometry,
  positionLocal,
  positionViewDirection,
  referenceAttribute,
  select,
  subBuild,
  vec3,
  vec4,
  varying,
} from 'three/tsl'
import { DoubleSide } from 'three'
import {
  MeshBasicNodeMaterial,
  MeshLambertNodeMaterial,
  MeshPhysicalNodeMaterial,
  MeshStandardNodeMaterial,
  type Node,
  type NodeBuilder,
  type NodeMaterial,
  type PhongLightingModel,
  type PhysicalLightingModel,
} from 'three/webgpu'
import type { InstancedMesh } from 'three'
import type { LampShade } from '../lampShade'
import type { SceneUniforms } from '../SceneUniforms'
import type { StyleOptions } from '../style'
import { bentView } from './bend'
import { AttributeBase, type Builder } from './builder'
import { IslandGloss, IslandLight, lampsAtCorner, type Taken } from './light'
import { bevelled } from './microBevel'
import { Reflections } from './reflections'
import { sinkInSnow, standRooted } from './rooted'
import { weatherOn, type Cover, type SnowOn } from './surfaceWeather'
import { swayOf } from './sway'

/**
 * What stands in `InstancedMesh` itself, not in its geometry: the renderer binds it by name for whichever mesh it draws.
 * (three's own way ties a material to one mesh in `WebGLRenderer`: a second one with it is drawn in the first one's places.
 * Its new renderer binds by name itself.)
 */
class OfInstance extends AttributeBase {
  static get type(): string {
    return 'OfInstance'
  }
  override generate(builder: Builder): string {
    const type = this.getNodeType(builder)
    if ((builder.renderer as { isRenderer?: boolean }).isRenderer)
      return referenceAttribute(this.getAttributeName(builder), type).build(builder, type) as string
    const name = builder.getAttribute(this.getAttributeName(builder), type).name
    return builder.shaderStage === 'vertex' ? name : (varying(this as unknown as Node).build(builder, type) as string)
  }
}
/** Where the instance stands, how it is turned and how big it is; for a material drawn as an `InstancedMesh`. */
export const instanceMatrix = new OfInstance('instanceMatrix', 'mat4') as unknown as Node<'mat4'>
/** The three numbers of an `InstancedMesh`'s `instanceColor`. */
export const instanceNumbers = new OfInstance('instanceColor', 'vec3') as unknown as Node<'vec3'>

/** A column of a matrix (three's typings have none). */
export const column = <T extends 'mat3' | 'mat4'>(m: Node<T>, i: number) =>
  (m as unknown as { element(i: number): Node<T extends 'mat3' ? 'vec3' : 'vec4'> }).element(i)

/** What of `StyleOptions` (style.ts) a node material has so far. */
export type NodeStyle = Pick<StyleOptions, 'sway' | 'roughShade' | 'shadeLoops' | 'lamps' | 'thin' | 'weather' | 'hideUnderSnow' | 'rooted'>

// oxlint-disable-next-line typescript/no-explicit-any -- a mixin's constructor
type Made<T> = new (...args: any[]) => T

/** A node material of the island: it bends with the world, sways, and one of it may be on many meshes. */
function ofIsland<B extends Made<NodeMaterial>>(Base: B) {
  return class extends Base {
    /** (fields, not a hook around them: a copy of the material has them too) */
    style: SceneUniforms['style'] | null = null
    /** Those of the whole island; without them it is lit as three lights such a material. */
    uniforms: SceneUniforms | null = null
    sway = 0
    hideUnderSnow = false
    rooted = false
    roughShade = false
    shadeLoops = false
    /** The numbers of an instance (`instanceColor`) are its colour, and not something else its shader is told by them. */
    readonly numbersAreColour: boolean = true

    /** What is built into the shader is in its key, or two materials alike but for that would share the first one's. */
    override customProgramCacheKey(): string {
      return `${super.customProgramCacheKey()}|island:${this.style ? 1 : 0}:${this.sway}:${this.roughShade ? 1 : 0}${this.shadeLoops ? 1 : 0}${this.hideUnderSnow ? 1 : 0}${this.rooted ? 1 : 0}`
    }

    /** What moves of the thing in its own space, before it is put in its place. */
    setupShape(many: boolean): void {
      const { style, uniforms, sway } = this
      const place = many ? instanceMatrix : null
      if (style && sway > 0) {
        const stands = place ? column(place, 3).xyz : vec3(0)
        const world = modelWorldMatrix.mul(vec4(stands, 1)).xz
        positionLocal.addAssign(swayOf(style, positionLocal, stands, world, sway))
      }
      if (uniforms && this.rooted) standRooted(uniforms, place)
      if (uniforms && this.hideUnderSnow) sinkInSnow(uniforms, place, this.rooted)
    }

    override setupPosition(builder: Builder): Node {
      const mesh = builder.object as InstancedMesh
      const many = mesh.isInstancedMesh === true
      this.setupShape(many)
      if (!many) return super.setupPosition(builder)
      positionLocal.assign(instanceMatrix.mul(vec4(positionLocal, 1)).xyz)
      // (as three does it in GLSL: turned and stretched, not sheared)
      const m = mat3(instanceMatrix)
      const [x, y, z] = [column(m, 0), column(m, 1), column(m, 2)]
      if (builder.hasGeometryAttribute('normal')) normalLocal.assign(m.mul(normalLocal.div(vec3(x.dot(x), y.dot(y), z.dot(z)))))
      if (mesh.instanceColor) instanceColor.assign(this.numbersAreColour ? instanceNumbers : vec3(1))
      if (this.positionNode) positionLocal.assign(subBuild(this.positionNode, 'POSITION', 'vec3'))
      return positionLocal
    }

    override setupPositionView(builder: NodeBuilder): Node {
      if (!this.style) return super.setupPositionView(builder)
      return bentView(this.style, modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz)
    }
  }
}

/** By facets a normal looks to the camera from both sides; by its corners it is turned round on the back. */
const cornerNormal = Fn((_none: unknown, builder: NodeBuilder) =>
  (builder as Builder).isFlatShading() ? normalViewGeometry : negateOnBackSide(normalViewGeometry),
)() as unknown as Node<'vec3'>
/** A petal is lit on its back as on its front. */
const petalNormal = Fn((_none: unknown, builder: NodeBuilder) =>
  (builder as Builder).isFlatShading() ? normalViewGeometry.mul(faceDirection) : normalViewGeometry,
)() as unknown as Node<'vec3'>

/** One that is lit, by the light of the whole island and of its rooms. */
function litOnIsland<B extends Made<NodeMaterial>>(Base: B) {
  return class extends ofIsland(Base) {
    lamps: LampShade | false = 'pixel'
    thin = false
    /** It stands outdoors: snow lies on it, rain wets it. */
    weather = false
    /**
     * What it says of its snow, if it has to (`SnowOn`). A node made anew for each material is a shader for each of them: make
     * it once for the whole family.
     */
    snowLiesOn: Node<'vec3'> | null = null
    snowStays: Node<'float'> | null = null
    snowHeight: Node<'float'> | null = null
    /** (of the shader being made) */
    protected cover: Cover | null = null

    override customProgramCacheKey(): string {
      return `${super.customProgramCacheKey()}|lit:${this.uniforms ? 1 : 0}:${this.lamps}:${this.thin ? 1 : 0}${this.userData.microBevel ? 1 : 0}${this.weather ? 1 : 0}`
    }

    /** How much of the sun behind a `thin` one glows through (`THIN` in style.ts). */
    thinness(): Node<'float'> {
      return float(1)
    }

    /** What its light has to know of it. */
    taken(uniforms: SceneUniforms): Taken {
      return { uniforms, lamps: this.lamps, thin: this.thin ? this.thinness() : null, cover: this.cover }
    }

    override setupPosition(builder: Builder): Node {
      const at = super.setupPosition(builder)
      if (this.uniforms && this.lamps === 'vertex' && !this.weather) lampsAtCorner(this.uniforms, modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz.toVar())
      return at
    }

    /** Its normal as its corners have it, with no relief (`nonPerturbedNormal`). */
    bareNormal(): Node<'vec3'> {
      return this.thin && this.side === DoubleSide ? petalNormal : cornerNormal
    }

    snowOn(): SnowOn {
      return { liesOn: this.snowLiesOn ?? this.bareNormal(), stays: this.snowStays, height: this.snowHeight }
    }

    override setupDiffuseColor(builder: NodeBuilder): void {
      super.setupDiffuseColor(builder)
      if (this.thin) diffuseColor.rgb.mulAssign(select(frontFacing, 1, 0.88))
      this.cover = null
      if (!this.uniforms || !this.weather) return
      const many = (builder.object as InstancedMesh).isInstancedMesh === true
      const stands = many
        ? (varying(modelWorldMatrix.mul(column(instanceMatrix, 3)).xz).setInterpolation('flat') as unknown as Node<'vec2'>)
        : column(modelWorldMatrix as unknown as Node<'mat4'>, 3).xz
      this.cover = weatherOn(this.uniforms, stands, this.snowOn())
    }

    override setupNormal(): Node<'vec3'> {
      // (three turns it round on the back; a petal is lit there as on its front)
      const turns = !this.thin || this.side !== DoubleSide || (this as { normalMap?: unknown }).normalMap
      const normal = turns ? (super.setupNormal() as Node<'vec3'>) : petalNormal
      return this.userData.microBevel ? bevelled(normal) : normal
    }
  }
}

export class IslandBasicMaterial extends ofIsland(MeshBasicNodeMaterial) {}

export class IslandLambertMaterial extends litOnIsland(MeshLambertNodeMaterial) {
  override setupLightingModel(): PhongLightingModel {
    if (!this.uniforms) return super.setupLightingModel() as PhongLightingModel
    return new IslandLight(this.taken(this.uniforms)) as unknown as PhongLightingModel
  }
}

export class IslandStandardMaterial extends litOnIsland(MeshStandardNodeMaterial) {
  override setupLightingModel(): PhysicalLightingModel {
    if (!this.uniforms) return super.setupLightingModel() as PhysicalLightingModel
    return new IslandGloss(this.taken(this.uniforms)) as unknown as PhysicalLightingModel
  }
  override setupEnvironment(): never {
    return (this.envMap ? new Reflections(null) : null) as never
  }
}

/** How much a coat of glaze mirrors seen straight on (three's `clearcoatF0`). */
const COAT_F0 = 0.04

/** One that mirrors the room it is in (`reflectsRoom` in RoomReflections.ts gives it the picture). */
export class IslandPhysicalMaterial extends litOnIsland(MeshPhysicalNodeMaterial) {
  override setupLightingModel(): PhysicalLightingModel {
    if (!this.uniforms) return super.setupLightingModel() as PhysicalLightingModel
    const features = [
      this.useClearcoat,
      this.useSheen,
      this.useIridescence,
      this.useAnisotropy,
      this.useTransmission,
      this.useDispersion,
      this.useRetroreflection,
      this.useDiffuseRoughness,
    ]
    return new IslandGloss(this.taken(this.uniforms), ...features) as unknown as PhysicalLightingModel
  }
  /** What glows by itself lies under the coat, as in GLSL; three's nodes put it on top. */
  override setupLighting(builder: NodeBuilder): Node {
    const light = super.setupLighting(builder) as Node<'vec3'>
    if (!this.useClearcoat) return light
    const dotVH = clearcoatNormalView.dot(positionViewDirection).clamp()
    const coat = clearcoat.mul(F_Schlick({ f0: float(COAT_F0), f90: float(1), dotVH }) as unknown as Node<'float'>)
    return light.sub(emissive.mul(coat))
  }
  override setupEnvironment(): never {
    return (this.envMap ? new Reflections(this.uniforms?.probe ?? null) : null) as never
  }
}
export type IslandMaterial = IslandBasicMaterial | IslandLambertMaterial | IslandStandardMaterial | IslandPhysicalMaterial

/** The node version of `stylize`. */
export function stylizeNodes<M extends IslandMaterial>(uniforms: SceneUniforms, material: M, style: NodeStyle = {}): M {
  const { sway = 0, roughShade = false, shadeLoops = false, hideUnderSnow = false, rooted = false } = style
  const { lamps = 'pixel', thin = false, weather = false } = style
  Object.assign(material, { style: uniforms.style, uniforms, sway, roughShade, shadeLoops, hideUnderSnow, rooted })
  if ('lamps' in material) Object.assign(material, { lamps, thin, weather })
  if (!material.depthWrite) material.forceSinglePass = true
  material.needsUpdate = true
  return material
}
