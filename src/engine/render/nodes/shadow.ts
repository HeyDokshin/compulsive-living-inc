import { BasicShadowMap, LinearFilter, type DepthTexture, type DirectionalLight, type Light, type LightShadow, type PointLight } from 'three'
import {
  cameraViewMatrix,
  Fn,
  lightShadowMatrix,
  normalLocal,
  positionWorld,
  reference,
  renderGroup,
  transformNormalToView,
  varying,
  vec3,
  vec4,
} from 'three/tsl'
import { PointShadowNode, ShadowNode, type Node, type NodeBuilder } from 'three/webgpu'
import type { Builder } from './builder'
import { lampFilter, pcssFilter } from './pcss'

type Target = { depthTexture: DepthTexture }
/** What three's typings leave out of a light's shadow. */
interface Shades extends Node {
  light: Light
  shadow: LightShadow
  setupShadowPosition(builder: NodeBuilder): void
  setupRenderTarget(shadow: LightShadow, builder: NodeBuilder): Target
  setupShadowCoord(builder: NodeBuilder, at: Node): Node
  getShadowFilterFn(type: number): unknown
  setupShadowFilter(builder: NodeBuilder, from: Target): Node
}
type Base = new (light: Light, shadow: LightShadow) => Shades

/**
 * The normal the thing itself has there, none if it has none, as in GLSL. (three's own would be worked out for a flat look from
 * the pixels beside, and a corner has none. Asked in here, for each shader: the shadow's node is one for all materials.)
 */
const normalThere = Fn((_: object, builder: NodeBuilder) =>
  (builder as Builder).hasGeometryAttribute('normal') ? transformNormalToView(normalLocal).transformNormalByInverseViewMatrix(cameraViewMatrix) : vec3(0),
) as unknown as () => Node<'vec3'>

/**
 * Where a point falls in the shadow map is worked out at the corners and runs evenly between them, as in GLSL: three does it
 * for each pixel, along the normal with all its relief, and turned over on the back of a leaf.
 */
const atCorners = (of: Shades): Node<'vec4'> => {
  const off = reference('normalBias', 'float', of.shadow).setGroup(renderGroup) as unknown as Node<'float'>
  return varying(lightShadowMatrix(of.light).mul(vec4(positionWorld.add(normalThere().mul(off)), 1))) as unknown as Node<'vec4'>
}

/** The new renderer makes a map that is only asked whether something is nearer; ours are asked how far it is. */
function plain(made: Target, builder: NodeBuilder): Target {
  const { isRenderer, shadowMap } = builder.renderer as unknown as { isRenderer?: boolean; shadowMap: { type: number } }
  if (isRenderer && shadowMap.type === BasicShadowMap) made.depthTexture.compareFunction = null
  return made
}

class SunShadow extends (ShadowNode as unknown as Base) {
  static get type(): string {
    return 'SunShadow'
  }
  override setupShadowPosition(): void {}
  override setupShadowCoord(builder: NodeBuilder): Node {
    return super.setupShadowCoord(builder, atCorners(this))
  }
  override setupRenderTarget(shadow: LightShadow, builder: NodeBuilder): Target {
    return plain(super.setupRenderTarget(shadow, builder), builder)
  }
  /** (a plain map none of three's own filters can read) */
  override getShadowFilterFn(type: number): unknown {
    return type === BasicShadowMap ? pcssFilter : super.getShadowFilterFn(type)
  }
  /**
   * three leaves the sampler out where nothing is smoothed. Asked for smoothing it makes one, for depths always without any, which
   * is how `pcssFilter` reads the map. (WebGL takes the filter at its word, and has no smoothed depths.)
   */
  override setupShadowFilter(builder: NodeBuilder, from: Target): Node {
    const { isWebGPUBackend } = (builder.renderer as unknown as { backend?: { isWebGPUBackend?: boolean } }).backend ?? {}
    if (isWebGPUBackend && from.depthTexture.compareFunction === null) from.depthTexture.magFilter = LinearFilter
    return super.setupShadowFilter(builder, from)
  }
}

class LampShadow extends (PointShadowNode as unknown as Base) {
  static get type(): string {
    return 'LampShadow'
  }
  override setupShadowPosition(): void {}
  override setupShadowCoord(builder: NodeBuilder): Node {
    return super.setupShadowCoord(builder, atCorners(this))
  }
  override setupRenderTarget(shadow: LightShadow, builder: NodeBuilder): Target {
    return plain(super.setupRenderTarget(shadow, builder), builder)
  }
  override getShadowFilterFn(type: number): unknown {
    return type === BasicShadowMap ? lampFilter : super.getShadowFilterFn(type)
  }
}

/** The light's shadows are ours from now on: node materials ask the shadow itself for its node. */
export function ownShadow(light: DirectionalLight | PointLight): void {
  const shadow = light.shadow as LightShadow & { shadowNode?: Node }
  shadow.shadowNode ??= (light as PointLight).isPointLight ? new LampShadow(light, shadow) : new SunShadow(light, shadow)
}
