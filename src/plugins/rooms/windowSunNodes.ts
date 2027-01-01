/** The sun's patch on a room's floor made of nodes: the window cut out of it as `windowSunMask.ts` does in GLSL, step by step. */
import type { NodeKit, PluginApi } from '@sdk'
import { MASK } from './windowSunMask'

type Three = PluginApi['render']['three']
type F = ReturnType<NodeKit['follow']['float']>
type V2 = ReturnType<NodeKit['follow']['vec2']>
type V4 = ReturnType<NodeKit['follow']['numbers']>
type Look = NonNullable<Parameters<NodeKit['basic']>[0]>

export interface MaskUniforms {
  /** Panes across and up. */
  uWlPanes: { value: InstanceType<Three['Vector2']> }
  /** Bar, soft, fade, blinds. */
  uWlShape: { value: InstanceType<Three['Vector4']> }
  /** Shade, 1 / size, time, 0. */
  uWlLeaves: { value: InstanceType<Three['Vector4']> }
}

/** How bright the patch is at a point of it: the material's opacity, and how much of the light comes through the window. */
function opacity({ tsl }: NodeKit): F {
  const { abs, attribute, clamp, dot, float, floor, Fn, fract, If, materialReference, max, min, mix, mod, smoothstep, vec2 } = tsl
  // (a room is built anew at every visit: the numbers are asked of the material drawn, so that all of them have one program)
  const told = (name: keyof MaskUniforms, type: 'vec2' | 'vec4') => materialReference(`userData.${name}.value`, type)
  const [panes, shape, leaves] = [
    told('uWlPanes', 'vec2') as unknown as V2,
    told('uWlShape', 'vec4') as unknown as V4,
    told('uWlLeaves', 'vec4') as unknown as V4,
  ]
  const bar = (d: F, b: F, s: F): F => min(1, max(0, min(d.add(s), b).sub(max(d.sub(s), b.negate()))).div(s.mul(2))).oneMinus()
  const edge = (d: F, s: F): F => clamp(d.add(s).div(s.mul(2)), 0, 1)
  const hash = (at: V2): F => {
    const p = fract(at.mul(vec2(...MASK.hash.by))).toVar()
    p.addAssign(dot(p, p.yx.add(MASK.hash.add)))
    return fract(p.x.add(p.y).mul(p.x))
  }
  const noise = (p: V2): F => {
    const i = floor(p).toVar()
    const f = fract(p).toVar()
    f.assign(f.mul(f).mul(f.mul(-2).add(3)))
    const at = (x: number, y: number) => hash(i.add(vec2(x, y)))
    return mix(mix(at(0, 0), at(1, 0), f.x), mix(at(0, 1), at(1, 1), f.x), f.y)
  }
  const through = Fn(() => {
    const far = (attribute('aWlFar', 'float') as unknown as F).toVar()
    const size = (attribute('aWlSize', 'vec2') as unknown as V2).toVar()
    const p = (attribute('aWlAt', 'vec2') as unknown as V2).mul(size).toVar()
    const s = shape.y.mul(far).add(MASK.least).toVar()
    const m = float(
      edge(p.x, s)
        .mul(edge(size.x.sub(p.x), s))
        .mul(edge(p.y, s))
        .mul(edge(size.y.sub(p.y), s)),
    ).toVar()
    const cell = size.div(panes).toVar()
    const d = abs(mod(p.add(cell.mul(0.5)), cell).sub(cell.mul(0.5))).toVar()
    If(panes.x.greaterThan(1.5), () => void m.mulAssign(bar(d.x, shape.x, s)))
    If(panes.y.greaterThan(1.5), () => void m.mulAssign(bar(d.y, shape.x, s)))
    If(shape.w.greaterThan(0.5), () => {
      const slat = size.y.div(shape.w).toVar()
      m.mulAssign(bar(abs(mod(p.y, slat).sub(slat.mul(0.5))), slat.mul(MASK.slat), s))
    })
    If(leaves.x.greaterThan(0), () => {
      const q = p
        .mul(leaves.y)
        .add(vec2(leaves.z, leaves.z.mul(MASK.drift)))
        .toVar()
      const leaf = noise(q)
        .mul(MASK.blots[0])
        .add(noise(q.mul(MASK.finer).add(MASK.off)).mul(MASK.blots[1]))
      m.mulAssign(leaves.x.mul(smoothstep(MASK.shade[0], MASK.shade[1], leaf)).oneMinus())
    })
    return m.div(far.mul(shape.z).add(1))
  })() as unknown as F
  return tsl.materialOpacity.mul(through)
}

const made = new WeakMap<NodeKit, F>()

/** The material of a room's patches: `look` with the window cut out of it, by these uniforms. */
export function windowSunNodes(kit: NodeKit, look: Look, uniforms: MaskUniforms): ReturnType<NodeKit['basic']> {
  let node = made.get(kit)
  if (!node) made.set(kit, (node = opacity(kit)))
  const material = kit.basic(look)
  Object.assign(material.userData, uniforms)
  material.opacityNode = node
  return material
}
