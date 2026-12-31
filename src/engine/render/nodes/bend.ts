import { cameraViewMatrix, dot, vec3, vec4 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import type { SceneUniforms } from '../SceneUniforms'
import { floatOf, vec2Of, vec3Of } from './uniforms'

/**
 * Where a point of the world is seen from the camera (view space): the world bends down away from the middle of the
 * picture, as `stylize` (style.ts) has it. Only what is seen bends; shadows are worked out on the unbent world.
 */
export function bentView(style: SceneUniforms['style'], world: Node<'vec3'>): Node<'vec3'> {
  const away = dot(world.xz.sub(vec3Of(style.uCurveCenter).xz), vec2Of(style.uCurveDir))
  const sunk = world.y.sub(floatOf(style.uCurve).mul(away).mul(away))
  return cameraViewMatrix.mul(vec4(vec3(world.x, sunk, world.z), 1)).xyz
}
