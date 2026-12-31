import { floor, mix, vec2 } from 'three/tsl'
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
