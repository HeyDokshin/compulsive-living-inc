import { acos, clamp, cos, exp, float, If, max, mix, mod, sin, smoothstep, step, vec2 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import type { SceneUniforms } from '../SceneUniforms'
import { pictureOf } from './pictures'
import { floatOf, numbersOf } from './uniforms'

/** The water as the ground beside it knows it, as nodes: line for line as in waterField.ts, what the shore asks for. */
type Field = SceneUniforms['waterField']
type Washing = Pick<SceneUniforms, 'waterLight' | 'puddle' | 'style'>
type F = Node<'float'>
type V2 = Node<'vec2'>

const TURN = Math.PI * 2

export const waterUV = (field: Field, xz: V2): V2 => xz.sub(numbersOf(field.uWaterMapOrigin).xy).div(numbersOf(field.uWaterMapSize).xy)
/** Is it on the island's map of its water? */
export const islandWater = (field: Field, uv: V2): Node<'bool'> =>
  floatOf(field.uWaterMapOn).greaterThan(0.5).and(uv.x.greaterThanEqual(0)).and(uv.y.greaterThanEqual(0)).and(uv.x.lessThanEqual(1)).and(uv.y.lessThanEqual(1))
/** How high the water nearest to a point stands (blocks; 0: there is none), and what kind it is. */
export function shoreInfo(field: Field, uv: V2): V2 {
  const info = vec2(0, 1).toVar()
  If(islandWater(field, uv).and(floatOf(field.uHasShore).greaterThanEqual(0.5)), () => {
    const b = pictureOf(field.uShoreMap).sample(uv).level(0).toVar()
    info.assign(vec2(b.x.mul(255).sub(0.125), b.y))
  })
  return info
}

/** Is it the sea (1), and no river or pond (0)? */
export const seaSurf = (kind: F): F => step(0.83, kind)
/** How much of a strong wind there is (0…1). */
const blown = ({ style }: Pick<SceneUniforms, 'style'>): F => floatOf(style.uWind).div(1.8).clamp()
const washAmplitude = (of: Washing, kind: F): F => mix(0.018, mix(0.048, 0.15, seaSurf(kind)), step(0.5, kind)).mul(mix(0.68, 1.18, blown(of)))
const washPhase = (phase: V2): F => phase.x.add(sin(phase.y).mul(0.48))

/** How wet the last wave that came so high (`h` over still water) has left the ground, 0…1: it dries between them, sooner in the sun and later in the rain. */
export function shoreMemory(of: Washing, phase: V2, kind: F, h: F): F {
  const { waterLight, puddle } = of
  const dry = floatOf(waterLight.uIce).oneMinus()
  const rain = floatOf(waterLight.uRain)
  const amp = washAmplitude(of, kind).mul(dry).toVar()
  const reach = amp.add(0.018).toVar()
  const cover = smoothstep(reach.sub(0.015), reach.add(0.006), h).oneMinus()
  const threshold = clamp(h.sub(0.018).div(max(0.001, amp)), -1, 1).toVar()
  const phi = mod(washPhase(phase), TURN).toVar()
  const age = max(0, float(TURN).sub(acos(threshold)).sub(phi)).toVar()
  If(cos(phi).greaterThanEqual(threshold), () => void age.assign(0))
  const rate = blown(of)
    .mul(0.56)
    .add(0.72)
    .mul(
      cos(phase.y)
        .mul(0.48 * 0.63)
        .add(0.96),
    )
  const tau = mix(2.9, 1.05, floatOf(waterLight.uDaylight).mul(rain.oneMinus())).mul(floatOf(puddle.uWetOpen).mul(0.8).add(rain.mul(0.7)).add(1))
  return cover.mul(exp(age.negate().div(max(0.1, rate.mul(tau))))).mul(dry)
}
