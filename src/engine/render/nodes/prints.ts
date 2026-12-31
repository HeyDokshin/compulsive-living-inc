import { abs, attribute, cos, dot, exp, float, Fn, length, max, mix, outputStruct, positionGeometry, sign, smoothstep, varying, vec2, vec4 } from 'three/tsl'
import { DoubleSide } from 'three'
import { NodeMaterial, type Node, type NodeBuilder } from 'three/webgpu'
import { PRINT_REACH } from '../ground/prints'
import type { SceneUniforms } from '../SceneUniforms'
import { PRINT_BLEND, type PrintLook } from '../SnowPrints'
import type { Builder } from './builder'
import { vNoise } from './noise'
import { pictureOf } from './pictures'
import { floatOf, numbersOf, vec3Of } from './uniforms'

/** Prints in the snow as nodes: how the ground reads the map of them, and how one is drawn into it, line for line as in ground/prints.ts. */
type Prints = SceneUniforms['prints']
type F = Node<'float'>
type V2 = Node<'vec2'>
type V4 = Node<'vec4'>

/** The map at a point: how high the snow stands over where it lay, and how packed it is. */
export function snowPrint(prints: Prints, xz: V2): V2 {
  const at = numbersOf(prints.uPrintsAt)
  return pictureOf(prints.uPrints).sample(xz.sub(at.xy).div(at.z)).level(0).rg
}
/** Which way the snow goes up there, over two texels. */
export function snowPrintSlope(prints: Prints, xz: V2): V2 {
  const at = numbersOf(prints.uPrintsAt)
  const q = at.z.div(at.w).toVar()
  const high = (x: F | number, z: F | number) => snowPrint(prints, xz.add(vec2(x, z))).x
  return vec2(high(q, 0).sub(high(q.negate(), 0)), high(0, q).sub(high(0, q.negate()))).div(q.mul(2))
}

/** How far outside an oval (below 0: inside). */
const oval = (p: V2, r: V2): F => {
  const k = length(p.div(r)).toVar()
  return k.mul(k.sub(1)).div(max(length(p.div(r.mul(r))), 1e-3))
}
const squared = (x: F): F => {
  const v = x.toVar()
  return v.mul(v)
}
/** From 1 down to 0 (GLSL's `smoothstep` with its ends the other way round: WGSL has none such). */
const falling = (from: number, to: number, x: F): F => smoothstep(to, from, x).oneMinus()

/** For the mesh of `SnowPrints`: a quad for each print of its ring. */
export function printNodes(look: PrintLook): NodeMaterial {
  const [place, turn] = [attribute('place', 'vec4') as unknown as V4, attribute('turn', 'vec4') as unknown as V4]
  // across the foot (its outer side is +x on both) and along it, in its own lengths
  const at = positionGeometry.xy.mul(PRINT_REACH * 2)
  const q = at.mul(place.z)
  const world = place.xy.add(vec2(turn.y, turn.x.negate()).mul(q.x)).add(turn.xy.mul(q.y))
  const vAt = varying(vec2(at.x.mul(sign(turn.z).negate()), at.y)) as unknown as V2
  const vWorld = varying(world) as unknown as V2
  const vPrint = varying(vec4(place.w.div(place.z), turn.w, abs(turn.z), place.z)) as unknown as V4

  const material = new NodeMaterial()
  Object.assign(material, PRINT_BLEND, { name: 'snow prints', fog: false })
  // (turned over for WebGPU below, its quads are seen from behind)
  material.side = DoubleSide
  material.forceSinglePass = true
  material.vertexNode = Fn((_: unknown, builder: NodeBuilder) => {
    const window = vec3Of(look.uWindow)
    const seen = world.sub(window.xy).div(window.z).mul(2).sub(1).toVar()
    // the first row of the map is the window's least z in either renderer: it is written once and read many times
    return vec4(seen.x, (builder as Builder).isFlipY() ? seen.y : seen.y.negate(), 0, 1)
  })() as unknown as V4
  material.fragmentNode = outputStruct(
    Fn(() => {
      const wide = vPrint.x.mul(0.5).toVar()
      // the sole leans in towards the other foot, the heel is narrower, the waist between them drawn in a little
      const sole = oval(vAt.sub(vec2(-0.03, 0.15)), vec2(wide, 0.35)).toVar()
      const heel = oval(vAt.sub(vec2(0.005, -0.3)), vec2(wide.mul(0.82), 0.2)).toVar()
      const k = heel.sub(sole).mul(0.5).div(0.2).add(0.5).clamp().toVar()
      const lump = vNoise(vWorld.mul(11))
        .mul(0.7)
        .add(vNoise(vWorld.mul(23).add(7)).mul(0.3))
        .toVar()
      const d = mix(heel, sole, k).sub(k.mul(0.2).mul(k.oneMinus())).add(lump.sub(0.5).mul(0.03)).toVar()
      // steep walls, a flat bottom
      const pressed = falling(0.05, -0.05, d).toVar()
      // the heel comes down hardest, its front edge is sharp; the arch bears least, the ball pushes off
      const arch = smoothstep(-0.17, -0.1, vAt.y)
        .mul(falling(0.16, -0.04, vAt.y))
        .toVar()
      const bars = floatOf(look.uTread)
        .mul(falling(-0.04, -0.09, d))
        .mul(arch.oneMinus())
        .mul(smoothstep(-0.5, 0.5, cos(vAt.y.mul(42))))
      const bottom = arch.mul(0.24).oneMinus().sub(lump.mul(0.08)).sub(bars.mul(0.14))
      const rim = exp(squared(d.sub(0.1).div(0.065)).negate()).mul(lump.mul(1.2).add(0.2))
      const ahead = vAt
        .sub(vec2(-0.03, 0.62))
        .div(vec2(wide.mul(1.1), 0.15))
        .toVar()
      const pushed = exp(dot(ahead, ahead).negate())
        .mul(lump.mul(0.7).add(0.4))
        .mul(smoothstep(-0.02, 0.08, d))
      const height = mix(rim.add(pushed).mul(floatOf(look.uRim)), bottom.negate(), pressed).mul(vPrint.y)
      // what it covers is as it leaves it; round it the snow is trodden a little more with each step
      const covers = smoothstep(0.14, 0.32, d).oneMinus().toVar()
      const round = smoothstep(0.3, 1.1, length(vAt)).oneMinus().mul(0.3)
      const share = max(covers, round).mul(vPrint.z).toVar()
      const packed = mix(1, mix(0.3, 1, pressed), covers)
      return vec4(vec2(mix(vPrint.y.mul(-0.45), height, covers), packed).mul(share), float(0), share)
    })() as unknown as V4,
  )
  return material
}
