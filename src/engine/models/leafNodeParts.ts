/** Pieces of the tree's shader as nodes: the same steps and numbers as in leafShader.ts, where it is said what they are for. */
import {
  abs,
  clamp,
  cross,
  dFdx,
  dFdy,
  dot,
  exp,
  faceDirection,
  floor,
  Fn,
  fract,
  max,
  min,
  mix,
  normalize,
  positionView,
  sign,
  smoothstep,
  uv,
  vec3,
  vec4,
} from 'three/tsl'
import type { Node } from 'three/webgpu'
import type { Color, Vector2 } from 'three'
import { colorOf, floatOf, vec2Of } from '../render/nodes/uniforms'

export type F = Node<'float'>
export type V2 = Node<'vec2'>
export type V3 = Node<'vec3'>
export type V4 = Node<'vec4'>

/** What `leafMaterial` tells its shader of a tree. */
export interface LeafUniforms {
  uLeaf: { value: Color }
  uLeafDeep: { value: Color }
  uLeafHigh: { value: Color }
  uLeafOwn: { value: Color }
  uLeafTone: { value: Vector2 }
  uLeafFill: { value: number }
  uLeafThickness: { value: number }
}

const hash = Fn(([at]: [V3]) => {
  const p = fract(at.mul(0.1031)).toVar()
  p.addAssign(dot(p, p.zyx.add(31.32)))
  return fract(p.x.add(p.y).mul(p.z))
}).setLayout({ name: 'leafHash', type: 'float', inputs: [{ name: 'at', type: 'vec3' }] }) as unknown as (at: V3) => F

/** Noise in the tree's own space, with its slope. */
export const leafNoise = Fn(([p]: [V3]) => {
  const i = floor(p).toVar()
  const f = fract(p).toVar()
  const u = f.mul(f).mul(f.mul(-2).add(3)).toVar()
  const du = f.mul(6).mul(f.oneMinus())
  const at = (x: number, y: number, z: number) => hash(i.add(vec3(x, y, z))).toVar()
  const [a, b, c, d] = [at(0, 0, 0), at(1, 0, 0), at(0, 1, 0), at(1, 1, 0)]
  const [e, g, h, k] = [at(0, 0, 1), at(1, 0, 1), at(0, 1, 1), at(1, 1, 1)]
  const [k1, k2, k3] = [b.sub(a).toVar(), c.sub(a).toVar(), e.sub(a).toVar()]
  const k4 = a.sub(b).sub(c).add(d).toVar()
  const k5 = a.sub(c).sub(e).add(h).toVar()
  const k6 = a.sub(b).sub(e).add(g).toVar()
  const k7 = b.sub(a).add(c).sub(d).add(e).sub(g).sub(h).add(k).toVar()
  const { x, y, z } = u
  const value = a.add(k1.mul(x)).add(k2.mul(y)).add(k3.mul(z)).add(k4.mul(x).mul(y)).add(k5.mul(y).mul(z)).add(k6.mul(z).mul(x)).add(k7.mul(x).mul(y).mul(z))
  const slope = vec3(
    k1.add(k4.mul(y)).add(k6.mul(z)).add(k7.mul(y).mul(z)),
    k2.add(k5.mul(z)).add(k4.mul(x)).add(k7.mul(z).mul(x)),
    k3.add(k6.mul(x)).add(k5.mul(y)).add(k7.mul(x).mul(y)),
  )
  return vec4(value, du.mul(slope))
}).setLayout({ name: 'leafNoise', type: 'vec4', inputs: [{ name: 'p', type: 'vec3' }] }) as unknown as (p: V3) => V4

export const leafClump = (at: V3): F =>
  leafNoise(at.div(3.4))
    .x.mul(0.9)
    .add(leafNoise(at.div(1.1).add(11.3)).x.mul(0.1))
export const leafKeep = (fill: F): F => mix(0.3, 0.7, fill)

export const LUMA = vec3(0.2126, 0.7152, 0.0722)
const hueOf = (c: V3): F => {
  const most = max(max(c.r, c.g), max(c.b, 1e-4))
  return max(smoothstep(0.04, 0.14, c.g.sub(c.r).div(most)), smoothstep(0.02, 0.1, min(c.r, c.b).sub(c.g).div(most)))
}

/** The colour of the leaves at a place on the crown, and how thin they are there (`w`). */
export function leafLook(of: LeafUniforms, soft: V3, kin: F, patchy: F, lies: V2): V4 {
  const said = vec2Of(of.uLeafTone)
  const [leaf, deep, high, own] = [of.uLeaf, of.uLeafDeep, of.uLeafHigh, of.uLeafOwn].map((c) => colorOf(c) as unknown as V3)
  const tone = clamp(dot(soft, LUMA).div(said.x), 0.6, 1.3).toVar()
  const plain = mix(own!.mul(tone), soft, hueOf(soft).mul(0.6))
  const older = mix(
    leaf!,
    deep!,
    smoothstep(0.1, 0.42, kin.mul(0.6).add(patchy.mul(0.4)))
      .oneMinus()
      .mul(0.85),
  )
  const season = mix(older, high!, smoothstep(0.6, 0.9, kin.mul(0.7).add(patchy.mul(0.3))).mul(0.8))
  const leaves = mix(plain.mul(mix(0.82, 1.16, kin)), season.mul(tone), said.y)
    .mul(mix(0.62, 1.16, smoothstep(0.25, 0.85, lies.x)))
    .mul(mix(0.8, 1.05, lies.y))
    .toVar()
  return vec4(max(vec3(0), mix(vec3(dot(leaves, LUMA)), leaves, 1.18)), smoothstep(0.6, 1.3, tone))
}

/** Bark: how high it stands (0…1), and its slope. */
export const barkRelief = Fn(([p]: [V3]) => {
  const bent = leafNoise(p.mul(vec3(0.5, 0.35, 0.5)).add(7)).x.toVar()
  const [s1, s2] = [vec3(1.9, 0.3, 1.9), vec3(5.2, 0.9, 5.2)]
  const a = leafNoise(p.mul(s1).add(bent.mul(1.6))).toVar()
  const b = leafNoise(p.mul(s2).add(bent.mul(2))).toVar()
  const ridge = (v: V4) => abs(v.x.mul(2).sub(1)).oneMinus()
  const slope = sign(a.x.sub(0.5))
    .mul(a.yzw)
    .mul(s1)
    .mul(-2 * 0.68)
    .sub(
      sign(b.x.sub(0.5))
        .mul(b.yzw)
        .mul(s2)
        .mul(2 * 0.32),
    )
  return vec4(ridge(a).mul(0.68).add(ridge(b).mul(0.32)).oneMinus(), slope.negate())
}).setLayout({ name: 'barkRelief', type: 'vec4', inputs: [{ name: 'p', type: 'vec3' }] }) as unknown as (p: V3) => V4

/** The normal of a surface that also rises by `rise` (view units) a pixel right and a pixel up. */
export function treeBump(at: V3, n: V3, rise: V2): V3 {
  const [dx, dy] = [dFdx(at).toVar(), dFdy(at).toVar()]
  const [r1, r2] = [cross(dy, n).toVar(), cross(n, dx)]
  const det = dot(dx, r1).toVar()
  return normalize(
    abs(det)
      .mul(n)
      .sub(sign(det).mul(rise.x.mul(r1).add(rise.y.mul(r2)))),
  )
}

/** The normal `n` with the relief `by` pressed into it, a reading of a picture of normals (`getTangentFrame` of three's GLSL). */
export function pressed(by: V3, n: V3): V3 {
  const [q0, q1] = [dFdx(positionView), dFdy(positionView)]
  const [st0, st1] = [dFdx(uv()).toVar(), dFdy(uv()).toVar()]
  const [a, b] = [cross(q1, n).toVar(), cross(n, q0).toVar()]
  const t = a.mul(st0.x).add(b.mul(st1.x)).toVar()
  const u = a.mul(st0.y).add(b.mul(st1.y)).toVar()
  const most = max(dot(t, t), dot(u, u)).toVar()
  const scale = (most.equal(0).select(0, most.inverseSqrt()) as unknown as F).mul(faceDirection).toVar()
  return normalize(t.mul(scale).mul(by.x).add(u.mul(scale).mul(by.y)).add(n.mul(by.z)))
}

/** How finely what is drawn over `at` can be seen: 1 close up, 0 where a pixel covers `none` of it. */
export const fineness = (dx: F, dy: F, all: number, none: number): F => smoothstep(all, none, max(dx, dy)).oneMinus()

/** Moss at the foot of a trunk, over its bark: the colour `own` with it. */
export function mossed(own: V3, at: V3, bark: F, side: F, moss: F, low: F): V3 {
  const spot = at.add(leafNoise(at.mul(0.9).add(3.7)).yzw.mul(1.6)).toVar()
  const rough = leafNoise(spot.mul(0.5))
    .x.mul(0.45)
    .add(leafNoise(spot.mul(1.7).add(5)).x.mul(0.33))
    .add(leafNoise(at.mul(5.3).add(9)).x.mul(0.22))
  const tufts = smoothstep(0.24, 0.76, rough).mul(0.7).add(bark.mul(0.3))
  const there = smoothstep(-1, 1, side.negate()).mul(0.5).add(0.42)
  const grown = smoothstep(-0.06, 0.4, low.mul(there).mul(moss).mul(1.25).sub(tufts.mul(0.8)))
  const green = mix(vec3(0.12, 0.19, 0.05), vec3(0.3, 0.4, 0.13), leafNoise(at.mul(5.5)).x)
  return mix(own, green.mul(mix(0.6, 1.2, smoothstep(0.1, 0.85, bark))), grown.mul(0.85))
}

/** The sun through the leaves towards who looks (the second part of `TREE_THROUGH`), of the sun's colour. */
export function sunThrough(of: LeafUniforms, color: V3, thin: F, n: V3, eye: V3, sun: V3): V3 {
  const through = max(dot(n, sun).negate(), 0).toVar()
  const rim = abs(dot(n, eye)).oneMinus().toVar()
  const back = smoothstep(-0.2, 0.95, dot(eye, sun).negate())
  const tint = max(color, vec3(0))
    .sqrt()
    .mul(vec3(1, 0.98, 0.55))
  const path = floatOf(of.uLeafThickness)
    .mul(mix(1.28, 0.68, thin))
    .div(max(0.44, through))
  const passed = exp(path.negate().mul(vec3(0.55, 0.75, 1.28)))
  return passed
    .mul(tint)
    .mul(back.mul(0.32).add(0.05))
    .mul(through.mul(0.75).add(rim.mul(rim).mul(0.65)))
}

/** The light rib down the middle of a leaf and the veins from it to the edge (0…1). */
export function leafVeins(across: F, up: F): F {
  const vein = abs(fract(up.sub(across.mul(0.22)).mul(5.5)).sub(0.5))
  const side = smoothstep(0.05, 0.2, vein)
    .oneMinus()
    .mul(smoothstep(0.5, 1, across).oneMinus())
    .mul(0.55)
  return max(smoothstep(0.03, 0.13, across).oneMinus(), side)
}
