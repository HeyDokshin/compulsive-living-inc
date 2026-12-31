import type { WebGLRenderer } from 'three'
import type { EngineConfig } from '../engineConfig'
import type { NodeKit } from './nodes/kit'
import type { SceneUniforms } from './SceneUniforms'

/**
 * Materials written in nodes (TSL) beside the GLSL ones, in the same WebGL renderer: the first step towards WebGPU. Which
 * families of the game's materials are such is said by `render.nodes`; none, and nothing of it is loaded or run.
 */
export class NodeMaterials {
  private kit: Promise<NodeKit> | null = null

  constructor(
    private renderer: WebGLRenderer,
    private uniforms: SceneUniforms,
  ) {}

  /** What they are made of; loaded when first asked for. */
  want(): Promise<NodeKit> {
    this.kit ??= import('./nodes/kit').then(({ NodeKit }) => new NodeKit(this.renderer, this.uniforms))
    return this.kit
  }

  applyConfig(families: EngineConfig['render']['nodes']): void {
    if (Object.values(families).some(Boolean)) void this.want()
  }
}
