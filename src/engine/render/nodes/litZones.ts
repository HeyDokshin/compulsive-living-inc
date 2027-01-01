import { Break, dot, float, Fn, If, Loop, min } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { LIT_ZONES } from '../litZones'
import type { SceneUniforms } from '../SceneUniforms'
import { foursOf, intOf, nth } from './uniforms'

/**
 * How lit the windows are at a place on the ground (`litAt` in litZones.ts): the share of the hour's light, 1 where nothing is
 * dimmed. Asked at a corner, by where the thing stands: one house, one light.
 */
export const litAt = (glow: Pick<SceneUniforms['glow'], 'uLitZone' | 'uLitZones'>, xz: Node<'vec2'>): Node<'float'> =>
  Fn(() => {
    const at = xz.toVar()
    const k = float(1).toVar()
    const count = intOf(glow.uLitZones)
    foursOf(glow.uLitZone, 4, LIT_ZONES / 4).forEach((places, m) =>
      If(count.greaterThan(m * 4), () => {
        Loop(4, ({ i }) => {
          const one = i as Node<'int'>
          If(one.add(m * 4).greaterThanEqual(count), () => void Break())
          const zone = nth(places, one).toVar()
          const d = at.sub(zone.xy).toVar()
          If(dot(d, d).lessThan(zone.z.mul(zone.z)), () => void k.assign(min(k, zone.w)))
        })
      }),
    )
    return k
  })() as unknown as Node<'float'>
