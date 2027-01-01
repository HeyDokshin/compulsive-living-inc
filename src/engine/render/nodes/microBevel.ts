import { abs, attribute, cross, dFdx, dFdy, dot, Fn, If, length, max, min, normalize, positionView, sign, smoothstep, vec4 } from 'three/tsl'
import type { Node, NodeBuilder } from 'three/webgpu'
import { EDGE_LEAN, LEAST_WIDTH, LOST_AT, microWidth } from '../microBevel'
import type { Builder } from './builder'
import { floatOf } from './uniforms'

/**
 * The normal (view space, as it is after the maps) leaning over at the outer edges of a voxel thing (`addMicroBevel` in
 * microBevel.ts, step by step). For `setupNormal`. A thing that says no `rimDistance` has no such edges.
 */
export const bevelled = (normal: Node<'vec3'>): Node<'vec3'> =>
  Fn((_: object, builder: NodeBuilder) => {
    if (!(builder as Builder).hasGeometryAttribute('rimDistance')) return normal
    const n = normal.toVar()
    // (both asked for here, before the branch)
    const rim = attribute('rimDistance', 'vec4').toVar() as unknown as Node<'vec4'>
    const at = positionView.toVar()
    const width = floatOf(microWidth)
    If(width.greaterThanEqual(LEAST_WIDTH), () => {
      const [dx, dy] = [dFdx(rim).toVar(), dFdy(rim).toVar()]
      const footprint = abs(dx).add(abs(dy))
      const near = smoothstep(vec4(0), vec4(max(width, LEAST_WIDTH)), rim).oneMinus()
      const fine = smoothstep(vec4(width), vec4(width.mul(LOST_AT).add(LEAST_WIDTH)), footprint).oneMinus()
      const weight = near.mul(fine).toVar()
      const [sx, sy] = [dFdx(at).toVar(), dFdy(at).toVar()]
      const [rx, ry] = [cross(sy, n).toVar(), cross(n, sx)]
      const outward = sign(dot(sx, rx))
        .negate()
        .mul(dot(dx, weight).mul(rx).add(dot(dy, weight).mul(ry)))
        .toVar()
      const amount = min(length(weight), 1)
      n.assign(normalize(n.add(outward.mul(amount.mul(EDGE_LEAN)).div(max(length(outward), 1e-8)))))
    })
    return n
  })() as unknown as Node<'vec3'>
