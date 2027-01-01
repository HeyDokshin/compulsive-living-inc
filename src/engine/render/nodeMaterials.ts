import type { WebGLRenderer } from 'three'
import type { EngineConfig } from '../engineConfig'
import type { NodeKit } from './nodes/kit'
import type * as SkyNodes from './nodes/sky'
import type * as PrintNodes from './nodes/prints'
import { treeLooks } from '../models/treeLooks'
import type { SceneUniforms } from './SceneUniforms'

type Families = EngineConfig['render']['nodes']
/** A family of materials that can be drawn by nodes. */
export type NodeFamily = keyof Families

/**
 * Materials written in nodes (TSL) beside the GLSL ones, in the same WebGL renderer: the first step towards WebGPU. Which
 * families of the game's materials are such is said by `render.nodes`; none, and nothing of it is loaded or run.
 */
export class NodeMaterials {
  /** What the sky and a room's backdrop are drawn by now (null: by GLSL); `IslandSky` looks here before every picture. */
  sky: typeof SkyNodes | null = null
  /** What the prints in the snow are drawn by now (null: by GLSL); `SnowPrints` looks here before every picture. */
  prints: typeof PrintNodes | null = null
  private kit: Promise<NodeKit> | null = null
  private loaded: NodeKit | null = null
  private families: Families | null = null

  constructor(
    private renderer: WebGLRenderer,
    private uniforms: SceneUniforms,
  ) {}

  /** What they are made of; loaded when first asked for. */
  want(): Promise<NodeKit> {
    this.kit ??= import('./nodes/kit').then(({ NodeKit }) => (this.loaded = new NodeKit(this.renderer, this.uniforms)))
    return this.kit
  }

  /** The same at once, if this family is drawn by nodes now; null: it is not, or they are still being loaded. */
  kitFor(family: NodeFamily): NodeKit | null {
    return this.families?.[family] ? this.loaded : null
  }

  applyConfig(families: Families): void {
    this.families = families
    if (!families.leaves) treeLooks.now = null
    else if (!treeLooks.now)
      void Promise.all([this.want(), import('../models/leafNodes')]).then(([, { treeNodes }]) => {
        if (this.families?.leaves) treeLooks.now = treeNodes(this.uniforms)
      })
    if (!families.sky) this.sky = null
    else if (!this.sky)
      void Promise.all([this.want(), import('./nodes/sky')]).then(([, sky]) => {
        if (this.families?.sky) this.sky = sky
      })
    if (!families.prints) this.prints = null
    else if (!this.prints)
      void Promise.all([this.want(), import('./nodes/prints')]).then(([, prints]) => {
        if (this.families?.prints) this.prints = prints
      })
  }
}
