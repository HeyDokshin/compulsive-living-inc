import { WebGLNodesHandler } from 'three/examples/jsm/tsl/WebGLNodesHandler.js'
import {
  Material,
  type BufferGeometry,
  type DepthTexture,
  type DirectionalLight,
  type Light,
  type LightShadow,
  type Mesh,
  type Object3D,
  type PointLight,
  type SkinnedMesh,
  type WebGLProgramParametersWithUniforms,
  type WebGLRenderer,
} from 'three'
import type { Node } from 'three/webgpu'
import { withKinds } from '../letGo'
import { ownShadow } from './shadow'

/** What the handler of three has beside what its typings tell. */
interface Inside {
  updateGeometryAttributes(builder: { bufferAttributes: unknown[] }, geometry: BufferGeometry): void
  updateShaderParameters(builder: unknown, parameters: WebGLProgramParametersWithUniforms): void
  onUpdateProgram(material: Material, program: object, properties: Properties): void
  updateNodes(nodes: unknown[]): void
}
type Uniforms = WebGLProgramParametersWithUniforms['uniforms']
type Made = { builder: unknown; uniforms: Uniforms }
/** What the renderer remembers of a material. */
type Properties = { programs: Map<string, object>; uniforms: Uniforms; skinning?: boolean }
type Frame = { nodeFrame: { material: Material; object: Object3D } }
type Stack = { renderStack: { sceneContext: { lightsNode: { getLights(): Lit[] } } }[] }
const three = WebGLNodesHandler.prototype as unknown as Inside
type Lit = Light & { readonly shadow?: LightShadow }
type Output = Node & { toneMapping(mapping: number): Node }

/** Node materials in the WebGL renderer: three's own bridge, with what it does not do for a game put right. */
export class NodesBridge extends WebGLNodesHandler {
  /** Whose each shadow map is, or was: a node made for a map that is no more reads the one its light has now. */
  private readonly shadowOf = new WeakMap<object, LightShadow>()
  /** What was made for each program of a material, in the order they were made: the renderer lists them (the key) in the same one. */
  private readonly made = new WeakMap<object, Made[]>()
  /** Asked for by three as a shader is made: what is done to a colour last. */
  declare getOutputCallback: (output: Output) => Node

  constructor(private readonly gl: WebGLRenderer) {
    super()
    // three makes every colour ready for the screen; what is drawn into a picture (and the game draws the island so) is
    // made ready later, with the whole of it
    const forScreen = this.getOutputCallback
    this.getOutputCallback = (output) => (gl.getRenderTarget() ? output : forScreen(output))
  }

  /** Takes the renderer over, once. */
  install(): void {
    this.gl.setNodesHandler(this)
    keepShadows(this.gl)
  }

  /**
   * three gives a program drawn for the first time what was made last for its material. The game makes a thing ready for the
   * island and for a room before it is seen: the last is then another program's, with other uniforms in other places.
   */
  onUpdateProgram(material: Material, program: object, properties: Properties): void {
    const nth = [...properties.programs.values()].indexOf(program)
    const own = this.made.get(properties.programs)?.[nth]
    if (own) {
      ;(material as { _latestBuilder?: unknown })._latestBuilder = own.builder
      properties.uniforms = own.uniforms
    }
    three.onUpdateProgram.call(this, material, program, properties)
  }

  /**
   * Before a thing is drawn three brings up to date what the material was drawn by last, with this thing in hand. With bones
   * in the one and none in the other that is an error; it is all done again once the renderer has chosen the right program.
   */
  updateNodes(nodes: unknown[]): void {
    const { material, object } = (this as unknown as Frame).nodeFrame
    const { skinning } = this.known(material)
    if (skinning !== undefined && skinning !== !!(object as SkinnedMesh).isSkinnedMesh) return
    three.updateNodes.call(this, nodes)
  }

  private known(material: Material): Properties {
    return (this.gl.properties as unknown as { get(of: Material): Properties }).get(material)
  }

  /**
   * three lets go of a geometry's buffers after every build, for the attributes a build may have added to it: they are
   * uploaded again, and ours are gone from memory by then (`letGo.ts`). Nothing was added, nothing to do.
   */
  updateGeometryAttributes(builder: { bufferAttributes: unknown[] }, geometry: BufferGeometry): void {
    if (builder.bufferAttributes.length) three.updateGeometryAttributes.call(this, builder, geometry)
  }

  /** three numbers the attributes one by one, a matrix among them too, though that takes four places: the renderer asks the program where they are. */
  updateShaderParameters(builder: unknown, parameters: WebGLProgramParametersWithUniforms): void {
    three.updateShaderParameters.call(this, builder, parameters)
    parameters.vertexShader = parameters.vertexShader.replace(/layout\( ?location ?= ?\d+ ?\) in /g, 'in ')
  }

  override build(material: Material, object: Object3D, parameters: WebGLProgramParametersWithUniforms): void {
    if (import.meta.env?.DEV) noHook(material)
    const { lightsNode } = (this as unknown as Stack).renderStack.at(-1)!.sceneContext
    for (const light of lightsNode.getLights()) {
      const { shadow } = light
      if (!shadow?.map) continue
      this.shadowOf.set(depthOf(shadow)!, shadow)
      ownShadow(light as DirectionalLight | PointLight)
    }
    withKinds((object as Mesh).geometry, () => super.build(material, object, parameters))
    // (the maps are made anew when their size or kind changes, and the shaders are not)
    for (const [name, uniform] of Object.entries(parameters.uniforms)) {
      const made: unknown = uniform.value
      const shadow = made && typeof made === 'object' ? this.shadowOf.get(made) : undefined
      if (!shadow) continue
      parameters.uniforms[name] = {
        get value() {
          return depthOf(shadow) ?? made
        },
      }
    }
    const { programs } = this.known(material)
    const all = this.made.get(programs) ?? []
    all.push({ builder: (material as { _latestBuilder?: unknown })._latestBuilder, uniforms: parameters.uniforms })
    this.made.set(programs, all)
  }
}

const depthOf = (shadow: LightShadow): DepthTexture | null => shadow.map?.depthTexture ?? null

/**
 * With a bridge in it the renderer draws all shadow maps whenever it compiles anything: a node shader needs them to be there.
 * The game compiles thing by thing while one plays (`Rehearsal`), and mostly GLSL: only one that is missing is drawn, and
 * only for a node material. Such a material is then looked at anew when it is drawn: compiling leaves it with the program
 * made last, and three does not see that where light plays no part.
 */
export function keepShadows(renderer: Pick<WebGLRenderer, 'compile' | 'shadowMap'>): void {
  const compile = renderer.compile.bind(renderer)
  renderer.compile = (what, camera, scene) => {
    const { shadowMap } = renderer
    const { autoUpdate, needsUpdate } = shadowMap
    const nodes = new Set<Material>()
    what.traverse((o) => {
      for (const m of [(o as Mesh).material].flat()) if ((m as { isNodeMaterial?: boolean } | undefined)?.isNodeMaterial) nodes.add(m)
    })
    const [there, held] = [[] as LightShadow[], [] as LightShadow[]]
    let missing = false
    if (nodes.size)
      (scene ?? what).traverse((o) => {
        const { shadow } = o as Lit
        if (!shadow || !o.castShadow) return
        if (shadow.map) there.push(shadow)
        else missing = true
      })
    if (missing) for (const s of there) if (s.autoUpdate) held.push(s)
    for (const s of held) s.autoUpdate = false
    if (!missing) shadowMap.autoUpdate = shadowMap.needsUpdate = false
    try {
      return compile(what, camera, scene)
    } finally {
      for (const s of held) s.autoUpdate = true
      if (!missing) Object.assign(shadowMap, { autoUpdate, needsUpdate })
      for (const m of nodes) m.needsUpdate = true
    }
  }
}

/** A node material's shader is made of nodes: the WebGPU renderer passes over a hook on it without a word. */
export function noHook(material: Material): void {
  if (material.onBeforeCompile !== Material.prototype.onBeforeCompile)
    throw new Error(`The node material "${material.name || material.type}" has an onBeforeCompile: it would not be asked. Say it in nodes (render/nodes).`)
}
