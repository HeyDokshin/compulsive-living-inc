import { dot, float, If, length, max, min, smoothstep, vec2, vec3, vec4 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import type { SceneUniforms } from '../SceneUniforms'
import { GONE_FROM, GONE_FULL, GONE_TAP, SLAB_END, SLAB_FROM, TRAIL_FROM, TRAIL_FULL } from '../snowCover'
import { fieldsAny, fieldsOf, groundFields } from './fields'
import { vPatch, vPatchD } from './noise'
import { floatOf, numbersOf } from './uniforms'

/** Where the snow lies on the ground, as nodes: `SNOW_NOISE_GLSL` of snowCover.ts line for line, and so what the game's code works out. */
export type OfSnow = Pick<SceneUniforms, 'snow' | 'fields'>
type F = Node<'float'>
type V2 = Node<'vec2'>
type V3 = Node<'vec3'>
type V4 = Node<'vec4'>

const q = GONE_TAP
/** The maps at four points round one (the order the slope is worked out by). */
const taps = (of: OfSnow, xz: V2): [V4, V4, V4, V4] => [
  groundFields(of.fields, xz.add(vec2(q, q))),
  groundFields(of.fields, xz.add(vec2(q, -q))),
  groundFields(of.fields, xz.add(vec2(-q, q))),
  groundFields(of.fields, xz.add(vec2(-q, -q))),
]
/** The maps softened over a block. */
const groundFieldsSoft = (of: OfSnow, xz: V2): V4 => {
  const [a, b, c, d] = taps(of, xz)
  return a.add(b).add(c).add(d).mul(0.25)
}

/** Cleared off (0…1). */
export function snowGoneSoft(of: OfSnow, xz: V2): F {
  const clear = numbersOf(of.fields.uFieldsClear)
  const gone = float(0).toVar()
  If(fieldsAny(clear), () => void gone.assign(fieldsOf(groundFieldsSoft(of, xz), clear)))
  return gone
}
/** The same with its slope: value, d/dx, d/dz. */
export function snowGoneSoftD(of: OfSnow, xz: V2): V3 {
  const clear = numbersOf(of.fields.uFieldsClear)
  const [a, b, c, d] = taps(of, xz).map((t) => fieldsOf(t, clear))
  const g = vec4(a!, b!, c!, d!).toVar()
  return vec3(dot(g, vec4(0.25)), vec2(dot(g, vec4(1, 1, -1, -1)), dot(g, vec4(1, -1, 1, -1))).mul(1 / (4 * q)))
}

/** How high over its line a drift may stand: less where a layer thins it (a trodden trail, a crown), whichever thins it more. */
export function snowTrod(of: OfSnow, xz: V2): F {
  const thins = numbersOf(of.fields.uFieldsThin)
  const thin = float(0).toVar()
  If(fieldsAny(thins), () => {
    const t = thins.mul(smoothstep(vec4(TRAIL_FROM), vec4(TRAIL_FULL), groundFieldsSoft(of, xz))).toVar()
    thin.assign(max(max(t.x, t.y), max(t.z, t.w)))
  })
  return floatOf(of.snow.uSnowEdge).mul(thin.oneMinus())
}

const snowDrifts = (xz: V2): F =>
  vPatch(xz.mul(0.17).add(3.7))
    .mul(0.72)
    .add(vPatch(xz.mul(0.48)).mul(0.28))
/** How high the drifts stand, and which way they rise. */
export const snowDriftsD = (xz: V2): V3 =>
  vPatchD(xz.mul(0.17).add(3.7))
    .mul(vec3(0.72, 0.1224, 0.1224))
    .add(vPatchD(xz.mul(0.48)).mul(vec3(0.28, 0.1344, 0.1344)))
const snowBare = (gone: F): F => smoothstep(GONE_FROM, GONE_FULL, gone).mul(2)

/** Snow settles in broad pillowy drifts: where the drift is above this, there is snow. */
export const snowLine = ({ snow }: Pick<OfSnow, 'snow'>): F => floatOf(snow.uSnow).mul(1.15).oneMinus()

/** How high the drift stands at a point: what thins or clears the snow taken off. */
export function snowDrift(of: OfSnow, xz: V2): F {
  const trod = snowTrod(of, xz).toVar()
  const d = snowDrifts(xz)
    .sub(snowBare(snowGoneSoft(of, xz)))
    .toVar()
  If(trod.lessThan(floatOf(of.snow.uSnowEdge)), () => void d.assign(min(d, snowLine(of).add(trod))))
  return d
}

/** The ground whose snow hangs over a slope: a bank belongs to the cell above it, not to the one it leans over (by lean blocks). */
export function snowTop(xz: V2, n: V3, lean: F): V2 {
  const l = length(n.xz).toVar()
  return xz.sub(n.xz.div(max(l, 1e-3)).mul(lean.add(0.3).mul(smoothstep(0.15, 0.6, l))))
}

/** 0…1 of the full depth: a sculpted slab with a rounded rim. `top`: the ground it belongs to. */
export function snowSlab(of: OfSnow, xz: V2, top: V2 = xz): F {
  const e = snowLine(of).toVar()
  const g = snowGoneSoft(of, top).toVar()
  const high = min(snowDrifts(xz).sub(snowBare(g)), e.add(snowTrod(of, top)))
  return smoothstep(e, e.add(floatOf(of.snow.uSnowEdge)), high).mul(smoothstep(SLAB_FROM, SLAB_END, g).oneMinus())
}
