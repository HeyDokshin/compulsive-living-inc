import { instanceColor, mat3, modelWorldMatrix, normalLocal, positionLocal, referenceAttribute, subBuild, vec3, vec4, varying } from 'three/tsl'
import {
  MeshBasicNodeMaterial,
  MeshLambertNodeMaterial,
  MeshStandardNodeMaterial,
  type Node,
  type NodeBuilder,
  type NodeMaterial,
  type PhongLightingModel,
} from 'three/webgpu'
import type { InstancedMesh } from 'three'
import type { SceneUniforms } from '../SceneUniforms'
import { bentView } from './bend'
import { AttributeBase, type Builder } from './builder'
import { IslandLight } from './light'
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
export interface NodeStyle {
  sway?: number
  roughShade?: boolean
}

// oxlint-disable-next-line typescript/no-explicit-any -- a mixin's constructor
type Made<T> = new (...args: any[]) => T

/** A node material of the island: it bends with the world, sways, and one of it may be on many meshes. */
function ofIsland<B extends Made<NodeMaterial>>(Base: B) {
  return class extends Base {
    /** (fields, not a hook around them: a copy of the material has them too) */
    style: SceneUniforms['style'] | null = null
    sway = 0
    roughShade = false
    /** The numbers of an instance (`instanceColor`) are its colour, and not something else its shader is told by them. */
    readonly numbersAreColour: boolean = true

    /** What is built into the shader is in its key, or two materials alike but for that would share the first one's. */
    override customProgramCacheKey(): string {
      return `${super.customProgramCacheKey()}|island:${this.style ? 1 : 0}:${this.sway}:${this.roughShade ? 1 : 0}`
    }

    /** What moves of the thing in its own space, before it is put in its place. */
    setupShape(many: boolean): void {
      if (!this.style || this.sway <= 0) return
      const stands = many ? column(instanceMatrix, 3).xyz : vec3(0)
      const world = modelWorldMatrix.mul(vec4(stands, 1)).xz
      positionLocal.addAssign(swayOf(this.style, positionLocal, stands, world, this.sway))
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

export class IslandBasicMaterial extends ofIsland(MeshBasicNodeMaterial) {}
export class IslandLambertMaterial extends ofIsland(MeshLambertNodeMaterial) {
  /** Those of the whole island; without them it is lit as three lights a Lambert. */
  uniforms: SceneUniforms | null = null

  override setupLightingModel(): PhongLightingModel {
    if (!this.uniforms) return super.setupLightingModel() as PhongLightingModel
    return new IslandLight(this.uniforms, false) as unknown as PhongLightingModel
  }
}
export class IslandStandardMaterial extends ofIsland(MeshStandardNodeMaterial) {}
export type IslandMaterial = IslandBasicMaterial | IslandLambertMaterial | IslandStandardMaterial

/** The node version of `stylize`. */
export function stylizeNodes<M extends IslandMaterial>(uniforms: SceneUniforms, material: M, { sway = 0, roughShade = false }: NodeStyle = {}): M {
  Object.assign(material, { style: uniforms.style, sway, roughShade }, material instanceof IslandLambertMaterial && { uniforms })
  if (!material.depthWrite) material.forceSinglePass = true
  material.needsUpdate = true
  return material
}
