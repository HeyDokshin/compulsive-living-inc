import { dot, floor, Fn, fract, mix, smoothstep, vec2, vec3 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import type { Texture } from 'three'
import { LAYER_STEP, NOISE_SIZE } from '../ground/noise'
import { pictureOf } from './pictures'

/**
 * Smooth noise in space, 0…1 (`noise3` of ground/noise.ts, line for line), from the shared picture of noise. Written out
 * where it is asked for: a function of its own (`Fn` with a layout) may read no uniform. three keeps the text of such a one
 * for all shaders, with the number the uniform had in the first of them.
 */
export function noise3(shared: { value: Texture }, p: Node<'vec3'>): Node<'float'> {
  const layer = floor(p.z).toVar()
  const f = p.z.sub(layer).toVar()
  const q = p.xy.add(layer.mul(vec2(...LAYER_STEP))).toVar()
  const i = floor(q).toVar()
  const g = q.sub(i).toVar()
  const at = i
    .add(g.mul(g).mul(g.mul(-2).add(3)))
    .add(0.5)
    .div(NOISE_SIZE)
  const s = pictureOf(shared).sample(at).level(0).toVar()
  return mix(s.x, s.w, f.mul(f).mul(f.mul(-2).add(3)))
}

type F = Node<'float'>
type V2 = Node<'vec2'>
type V3 = Node<'vec3'>
const cell = (p: V2): { i: V2; f: V2 } => {
  const i = floor(p).toVar()
  return { i, f: p.sub(i).toVar() }
}
const eased = (f: V2): V2 => f.mul(f).mul(f.mul(-2).add(3))

const hashed = (at: V2): F => {
  const p = fract(at.mul(vec2(0.1031, 0.103))).toVar()
  p.addAssign(dot(p, p.yx.add(33.33)))
  return fract(p.x.add(p.y).mul(p.x))
}
/** A number of its own for each point (`hash12` of snowCover.ts, `vHash`). */
export const vHash = Fn(([p]: [V2]) => hashed(p)).setLayout({
  name: 'vHash',
  type: 'float',
  inputs: [{ name: 'p', type: 'vec2' }],
}) as unknown as (p: V2) => F

/** Smooth noise, the very one the game's code works out (`noise2`): where snow and puddles lie, clouds. */
export const vNoise = Fn(([p]: [V2]) => {
  const { i, f } = cell(p)
  const u = eased(f).toVar()
  const at = (x: number, y: number) => hashed(i.add(vec2(x, y)))
  return mix(mix(at(0, 0), at(1, 0), u.x), mix(at(0, 1), at(1, 1), u.x), u.y)
}).setLayout({ name: 'vNoise', type: 'float', inputs: [{ name: 'p', type: 'vec2' }] }) as unknown as (p: V2) => F

/** The same with its slope: value, d/dx, d/dy. */
export const vNoiseD = Fn(([p]: [V2]) => {
  const { i, f } = cell(p)
  const u = eased(f).toVar()
  const du = f.mul(6).mul(f.oneMinus())
  const at = (x: number, y: number) => hashed(i.add(vec2(x, y))).toVar()
  const [a, b, c, d] = [at(0, 0), at(1, 0), at(0, 1), at(1, 1)]
  const k = a.sub(b).sub(c).add(d)
  return vec3(mix(mix(a, b, u.x), mix(c, d, u.x), u.y), du.mul(vec2(b, c).sub(a).add(u.yx.mul(k))))
}).setLayout({ name: 'vNoiseD', type: 'vec3', inputs: [{ name: 'p', type: 'vec2' }] }) as unknown as (p: V2) => V3

/** Soft patches: two octaves (`patch` of snowCover.ts). */
export const vPatch = (p: V2): F =>
  smoothstep(
    0.15,
    0.85,
    vNoise(p)
      .mul(0.7)
      .add(vNoise(p.mul(2.3).add(7.1)).mul(0.3)),
  )
/** The same with their slope. */
export function vPatchD(p: V2): V3 {
  const n = vNoiseD(p)
    .mul(0.7)
    .add(vNoiseD(p.mul(2.3).add(7.1)).mul(vec3(0.3, 0.69, 0.69)))
    .toVar()
  const t = n.x.sub(0.15).div(0.7).clamp().toVar()
  return vec3(t.mul(t).mul(t.mul(-2).add(3)), n.yz.mul(t.mul(6).mul(t.oneMinus()).div(0.7)))
}

const read = (shared: { value: Texture }, p: V2): Node<'vec4'> => {
  const { i, f } = cell(p)
  return pictureOf(shared)
    .sample(i.add(eased(f)).add(0.5).div(NOISE_SIZE))
    .level(0)
}
/** Noise for looks alone, from the shared picture of it (`tNoise` of ground/noise.ts). */
export const tNoise = (shared: { value: Texture }, p: V2): F => read(shared, p).x
/** The same with its slope: value, d/dx, d/dy. */
export function tNoiseGrad(shared: { value: Texture }, p: V2): V3 {
  const s = read(shared, p).toVar()
  return vec3(s.x, s.yz.sub(0.5))
}
/** Soft patches of it. */
export const tPatch = (shared: { value: Texture }, p: V2): F =>
  smoothstep(
    0.15,
    0.85,
    tNoise(shared, p)
      .mul(0.7)
      .add(tNoise(shared, p.mul(2.3).add(7.1)).mul(0.3)),
  )
