import { cos, dot, max, sin, vec3 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import type { SceneUniforms } from '../SceneUniforms'
import { GUST_MEAN, WIND_DELAY } from '../wind'
import { floatOf, numbersOf } from './uniforms'

type Style = SceneUniforms['style']

/** 0…1: how hard it gusts at world (x, z), for what answers `delay` seconds late (`gustAt` in wind.ts, line for line). */
export function windGust(style: Style, xz: Node<'vec2'>, delay: number | Node<'float'>): Node<'float'> {
  const wave = numbersOf(style.uGust)
  const along = dot(xz, wave.xy).sub(floatOf(style.uTime).sub(delay).mul(wave.z)).toVar()
  const across = xz.y.mul(wave.x).sub(xz.x.mul(wave.y)).mul(0.31)
  const front = sin(along.add(sin(across).mul(0.8)))
    .mul(0.5)
    .add(0.5)
  const lulls = sin(along.mul(0.37).add(1.7)).mul(0.5).add(0.5)
  return front.mul(lulls.mul(0.55).add(0.45))
}

/** What the gusts do to a sway: × this, 1 on average (`gustGain` in wind.ts). */
export function windGain(style: Style, xz: Node<'vec2'>, delay: number): Node<'float'> {
  const depth = numbersOf(style.uGust).w
  return depth.oneMinus().add(depth.mul(windGust(style, xz, delay)).div(GUST_MEAN))
}

/**
 * How far the wind has a point of a plant over, in the plant's own space (`plantLean` in wind.ts). `at`: the point;
 * `stands`: where its instance stands (0 for a thing by itself), `world`: the same in the world; `amount`: `StyleOptions.sway`.
 */
export function swayOf(style: Style, at: Node<'vec3'>, stands: Node<'vec3'>, world: Node<'vec2'>, amount: number): Node<'vec3'> {
  const ph = floatOf(style.uTime).mul(1.6).add(stands.x.mul(0.37)).add(stands.z.mul(0.53)).toVar()
  const k = max(at.y, 0)
    .mul(amount)
    .mul(floatOf(style.uWind))
    .mul(windGain(style, world, WIND_DELAY.plants))
    .toVar()
  return vec3(sin(ph).mul(k), 0, cos(ph.mul(0.8)).mul(k).mul(0.6))
}
