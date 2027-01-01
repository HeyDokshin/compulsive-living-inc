import { dot, min, step, vec4 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import type { SceneUniforms } from '../SceneUniforms'
import { pictureOf } from './pictures'
import { numbersOf } from './uniforms'

/** The layers of the island's ground as nodes, line for line as in ground/fields.ts. */
type Fields = SceneUniforms['fields']
type V4 = Node<'vec4'>

/** The layers at a point, 0…1 each (none off the island: an islet far off it has no layers). */
export function groundFields(fields: Fields, xz: Node<'vec2'>): V4 {
  const uv = xz.sub(numbersOf(fields.uFieldsOrigin).xy).div(numbersOf(fields.uFieldsSize).xy).toVar()
  // (without a branch: a dozen of them for a corner or a pixel under snow cost the M1 a twentieth of the winter's ground; 0 off the map, not on its very rim)
  const off = uv.sub(uv.clamp()).abs()
  return pictureOf(fields.uFields)
    .sample(uv)
    .level(0)
    .mul(step(off.x.add(off.y), 0))
}
/** Does any layer do this (`which` is one of uFieldsClear, uFieldsDry…)? */
export const fieldsAny = (which: V4): Node<'bool'> => dot(which, vec4(1)).greaterThan(0)
/** How much of the layers that do this lies here, 0…1. */
export const fieldsOf = (all: V4, which: V4): Node<'float'> => min(1, dot(all, which))
