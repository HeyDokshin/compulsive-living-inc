import { WebGLNodesHandler } from 'three/examples/jsm/tsl/WebGLNodesHandler.js'
import {
  BasicShadowMap,
  Material,
  type BufferGeometry,
  type DepthTexture,
  type Light,
  type LightShadow,
  type Mesh,
  type Object3D,
  type PointLight,
  type WebGLProgramParametersWithUniforms,
  type WebGLRenderer,
} from 'three'
import type { Node } from 'three/webgpu'
import { withKinds } from '../letGo'
import { lampFilter, pcssFilter } from './pcss'

/** What the handler of three has beside what its typings tell. */
interface Inside {
  updateGeometryAttributes(builder: { bufferAttributes: unknown[] }, geometry: BufferGeometry): void
  updateShaderParameters(builder: unknown, parameters: WebGLProgramParametersWithUniforms): void
}
const three = WebGLNodesHandler.prototype as unknown as Inside
type Lit = Light & { readonly shadow?: LightShadow }
type Output = Node & { toneMapping(mapping: number): Node }

/** Node materials in the WebGL renderer: three's own bridge, with what it does not do for a game put right. */
export class NodesBridge extends WebGLNodesHandler {
  /** Whose each shadow map is, or was: a node made for a map that is no more reads the one its light has now. */
  private readonly shadowOf = new WeakMap<object, LightShadow>()
  private lights: readonly Lit[] = []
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

  override updateLights(lights: Light[]): void {
    this.lights = lights as Lit[]
    super.updateLights(lights)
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
    for (const light of this.lights) {
      const { shadow } = light
      if (!shadow?.map) continue
      this.shadowOf.set(depthOf(shadow)!, shadow)
      // (a plain map none of three's own filters can read)
      const ours = (light as unknown as PointLight).isPointLight ? lampFilter : pcssFilter
      ;(shadow as { filterNode?: unknown }).filterNode = this.gl.shadowMap.type === BasicShadowMap ? ours : null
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
  }
}

const depthOf = (shadow: LightShadow): DepthTexture | null => shadow.map?.depthTexture ?? null

/**
 * With a bridge in it the renderer draws all shadow maps whenever it compiles anything: a node shader needs them to be there.
 * The game compiles thing by thing while one plays (`Rehearsal`), and mostly GLSL: they are drawn only where one is missing
 * and a node material asks for it.
 */
export function keepShadows(renderer: Pick<WebGLRenderer, 'compile' | 'shadowMap'>): void {
  const compile = renderer.compile.bind(renderer)
  renderer.compile = (what, camera, scene) => {
    const { shadowMap } = renderer
    const { autoUpdate, needsUpdate } = shadowMap
    let [nodes, missing] = [false, false]
    what.traverse((o) => {
      if ([(o as Mesh).material].flat().some((m) => (m as { isNodeMaterial?: boolean } | undefined)?.isNodeMaterial)) nodes = true
    })
    if (nodes) (scene ?? what).traverse((o) => void ((o as Lit).isLight && o.castShadow && !(o as Lit).shadow?.map && (missing = true)))
    if (missing) return compile(what, camera, scene)
    shadowMap.autoUpdate = shadowMap.needsUpdate = false
    try {
      return compile(what, camera, scene)
    } finally {
      shadowMap.autoUpdate = autoUpdate
      shadowMap.needsUpdate = needsUpdate
    }
  }
}

/** A node material's shader is made of nodes: the WebGPU renderer passes over a hook on it without a word. */
export function noHook(material: Material): void {
  if (material.onBeforeCompile !== Material.prototype.onBeforeCompile)
    throw new Error(`The node material "${material.name || material.type}" has an onBeforeCompile: it would not be asked. Say it in nodes (render/nodes).`)
}
