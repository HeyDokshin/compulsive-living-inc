import { abs, cos, dot, sin, vec2 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import type { SceneUniforms } from '../SceneUniforms'
import { tNoise } from './noise'
import { floatOf, numbersOf } from './uniforms'

/** The light the waves throw on what lies under water, as nodes: `CAUSTIC_GLSL` of waterLight.ts line for line. */
type Water = SceneUniforms['waterLight']
type F = Node<'float'>
type V2 = Node<'vec2'>

const [ALONG, ACROSS] = [vec2(0.58, 0.81), vec2(-0.81, 0.58)]
/** Where the swell is at a point. */
export const swellPhase = (water: Water, xz: V2): V2 => vec2(dot(xz, ALONG), dot(xz, ACROSS)).mul(vec2(0.82, 0.59)).sub(numbersOf(water.uSwellOffset).xy)
const swellSlope = (phase: V2): V2 => ALONG.mul(cos(phase.x.add(sin(phase.y).mul(0.48))).mul(0.82)).add(ACROSS.mul(cos(phase.y).mul(0.59)))

/** How much sun there is for it. */
export const causticSun = (water: Water): F =>
  floatOf(water.uDaylight).mul(floatOf(water.uCaustics)).mul(floatOf(water.uIce).oneMinus()).mul(floatOf(water.uRain).clamp().mul(0.72).oneMinus())
/** Where on the pattern a point of the bed is: the swell bends it. */
export const causticUV = (water: Water, xz: V2): V2 => xz.add(swellSlope(swellPhase(water, xz).toVar()).mul(0.11)).mul(floatOf(water.uCausticScale))

/** Bright lines the waves focus on the bed: the ridges of two drifting, warped noises. */
export function caustic({ uNoise }: SceneUniforms['noise'], p: V2, t: F): F {
  const slow = p.mul(0.7)
  const q = p.add(vec2(tNoise(uNoise, slow.add(t.mul(0.21))), tNoise(uNoise, slow.sub(t.mul(0.17)).add(5.3))).mul(1.6)).toVar()
  const ridge = (at: V2) => abs(tNoise(uNoise, at).mul(2).sub(1)).oneMinus()
  const a = ridge(q.mul(1.9).add(t.mul(0.13)))
  const b = ridge(q.mul(2.7).sub(t.mul(0.11)).add(9.1))
  return a.pow(7).add(b.pow(9).mul(0.7))
}
