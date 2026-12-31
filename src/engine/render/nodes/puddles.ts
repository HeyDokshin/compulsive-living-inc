import { smoothstep, vec2 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { PUDDLE_RIM } from '../puddles'
import type { SceneUniforms } from '../SceneUniforms'
import { vNoise, vPatch } from './noise'
import { floatOf } from './uniforms'

/** Where rain water stands, as nodes: line for line as in puddles.ts. */
type Puddle = SceneUniforms['puddle']
type F = Node<'float'>

/** 0…1: how deep a hollow the ground has at world (x, z). */
export const puddleField = (xz: Node<'vec2'>): F =>
  vPatch(xz.mul(0.29).add(vec2(21.3, 8.9)))
    .mul(0.7)
    .add(vNoise(xz.mul(0.9).add(3.1)).mul(0.3))
/** The hollows deeper than this are full. */
export const puddleLine = (puddle: Puddle): F => floatOf(puddle.uWetness).mul(floatOf(puddle.uPuddles)).oneMinus()
/** 0…1: standing water. */
export function puddleMask(puddle: Puddle, field: F): F {
  const e = puddleLine(puddle).toVar()
  return smoothstep(e, e.add(PUDDLE_RIM), field)
}
