import * as tsl from 'three/tsl'
import type { DirectionalLight, MeshBasicMaterialParameters, MeshLambertMaterialParameters, MeshStandardMaterialParameters, WebGLRenderer } from 'three'
import type { SceneUniforms } from '../SceneUniforms'
import { NodesBridge } from './bridge'
import { instanceMatrix, instanceNumbers, IslandBasicMaterial, IslandLambertMaterial, IslandStandardMaterial, stylizeNodes, type NodeStyle } from './material'
import { pcssFilter } from './pcss'
import { swayOf, windGain, windGust } from './sway'
import { colorOf, floatOf, mat4Of, numbersOf, textureOf, vec2Of, vec3Of } from './uniforms'

/**
 * All that node materials are made of. This module and what it imports is three's node system, a third of a megabyte: it
 * is reached by `import()` only (nodeMaterials.ts), and is not run where nobody wants such a material.
 */
export class NodeKit {
  /** three's shading language, as it is. */
  readonly tsl = tsl
  /** A shared `{ value }` as a node that follows it. */
  readonly follow = { float: floatOf, vec2: vec2Of, vec3: vec3Of, color: colorOf, mat4: mat4Of, numbers: numbersOf, texture: textureOf }
  /** Of the instance being drawn: its matrix, and the three numbers of its `instanceColor`. */
  readonly instance = { matrix: instanceMatrix, numbers: instanceNumbers }
  readonly wind = { gust: windGust, gain: windGain, sway: swayOf }

  constructor(
    renderer: WebGLRenderer,
    readonly uniforms: SceneUniforms,
    private sun: DirectionalLight,
  ) {
    renderer.setNodesHandler(new NodesBridge())
  }

  /** Materials that go with the world as `stylize`d ones do. One may be on many meshes, `InstancedMesh`es too. */
  basic(look: MeshBasicMaterialParameters = {}, style?: NodeStyle): IslandBasicMaterial {
    return stylizeNodes(this.uniforms, new IslandBasicMaterial(look), style)
  }
  lambert(look: MeshLambertMaterialParameters = {}, style?: NodeStyle): IslandLambertMaterial {
    return stylizeNodes(this.uniforms, new IslandLambertMaterial(look), style)
  }
  standard(look: MeshStandardMaterialParameters = {}, style?: NodeStyle): IslandStandardMaterial {
    return stylizeNodes(this.uniforms, new IslandStandardMaterial(look), style)
  }

  /** Whether the sun's shadow map is read by us (`BasicShadowMap`: nothing else can) or by three's own filter. */
  softShadows(on: boolean): void {
    ;(this.sun.shadow as { filterNode?: unknown }).filterNode = on ? pcssFilter : null
  }
}
