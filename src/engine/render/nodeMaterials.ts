import type { DirectionalLight, WebGLRenderer } from 'three'
import type { EngineConfig } from '../engineConfig'
import type { NodeKit } from './nodes/kit'
import type { SceneUniforms } from './SceneUniforms'

/**
 * Materials written in nodes (TSL) beside the GLSL ones, in the same WebGL renderer: the first step towards WebGPU. Which
 * families of the game's materials are such is said by `render.nodes`; none, and nothing of it is loaded or run.
 */
export class NodeMaterials {
  private kit: Promise<NodeKit> | null = null
  private soft = false

  constructor(
    private renderer: WebGLRenderer,
    private uniforms: SceneUniforms,
    private sun: DirectionalLight,
  ) {}

  /** What they are made of; loaded when first asked for. */
  want(): Promise<NodeKit> {
    this.kit ??= import('./nodes/kit').then(({ NodeKit }) => {
      const kit = new NodeKit(this.renderer, this.uniforms, this.sun)
      kit.softShadows(this.soft)
      return kit
    })
    return this.kit
  }

  /** The settings, or how shadows are drawn, have changed. */
  applyConfig(families: EngineConfig['render']['nodes'], softShadows: boolean): void {
    this.soft = softShadows
    void this.kit?.then((kit) => kit.softShadows(this.soft))
    if (Object.values(families).some(Boolean)) void this.want()
  }
}
