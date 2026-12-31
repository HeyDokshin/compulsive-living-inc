import { WebGLNodesHandler } from 'three/examples/jsm/tsl/WebGLNodesHandler.js'
import { Material, type BufferGeometry, type Object3D, type WebGLProgramParametersWithUniforms } from 'three'

/** What the handler of three has beside what its typings tell. */
interface Inside {
  updateGeometryAttributes(builder: { bufferAttributes: unknown[] }, geometry: BufferGeometry): void
  updateShaderParameters(builder: unknown, parameters: WebGLProgramParametersWithUniforms): void
}
const three = WebGLNodesHandler.prototype as unknown as Inside

/** Node materials in the WebGL renderer: three's own bridge, with what it does not do for a game put right. */
export class NodesBridge extends WebGLNodesHandler {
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
    super.build(material, object, parameters)
  }
}

/** A node material's shader is made of nodes: the WebGPU renderer passes over a hook on it without a word. */
export function noHook(material: Material): void {
  if (material.onBeforeCompile !== Material.prototype.onBeforeCompile)
    throw new Error(`The node material "${material.name || material.type}" has an onBeforeCompile: it would not be asked. Say it in nodes (render/nodes).`)
}
