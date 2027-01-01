import {
  clamp,
  cubeTexture,
  dFdx,
  dFdy,
  float,
  floor,
  Fn,
  fract,
  If,
  int,
  Loop,
  mat2,
  min,
  mix,
  reference,
  renderGroup,
  screenCoordinate,
  screenSize,
  smoothstep,
  step,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import type { Node, NodeBuilder } from 'three/webgpu'
import type { CubeDepthTexture, DepthTexture, LightShadow } from 'three'
import { TextureBase, type Builder } from './builder'
import { PCSS_FILTER, PCSS_LEAN, PCSS_MAX_TEXELS, PCSS_ROUGH_FILTER, PCSS_ROUGH_SEARCH, PCSS_SEARCH, PCSS_STEP } from '../pcss'

/**
 * The shadow map read at coordinates that go up, as in GLSL. three turns them over for each read, by a uniform it asks
 * every time; there are thirty reads for a pixel here, and which way up the map is is known when the shader is made.
 */
class ShadowDepth extends TextureBase {
  static get type(): string {
    return 'ShadowDepth'
  }
  override setupUV(builder: Builder, uv: Node): Node {
    if (builder.isFlipY()) return uv
    const at = uv as Node<'vec2'>
    return vec2(at.x, at.y.oneMinus())
  }
  /**
   * For WebGPU three reads such a map texel by texel, and asks its size anew for each. By a sampler, as WebGL does, an M1 needs
   * 0.8 ms less for a picture of 3 megapixels (HEY-266); `SunShadow` sees to it that there is one.
   */
  override generateSnippet(builder: Builder, map: string, uv: string, ...more: unknown[]): string {
    if (builder.isFlipY()) return super.generateSnippet(builder, map, uv, ...more)
    // (a card with less than the whole of WebGPU has the map as a picture of four numbers)
    const { compatibilityMode } = (builder.renderer as unknown as { backend: { compatibilityMode?: boolean } }).backend
    return `textureSampleLevel( ${map}, ${map}_sampler, ${uv}, 0 )${compatibilityMode ? '.x' : ''}`
  }
}

/** The pixel, counted from the lowest row as in GLSL (`gl_FragCoord`). */
export const pixelAt = (): Node<'vec2'> => vec2(screenCoordinate.x, screenSize.y.sub(screenCoordinate.y))

type FilterInputs = {
  depthTexture: DepthTexture
  /** As three hands it over: its y goes down. */
  shadowCoord: Node<'vec3'>
  shadow: LightShadow
}

/** One number of the four (three's typings have no such reading). */
const part = (of: Node<'vec4'>, i: Node<'int'>) => (of as unknown as { element(i: Node<'int'>): Node<'float'> }).element(i)

/** A lamp's shadows in a plain map: one look at its depth, as in GLSL (three's own asks the card to compare, and a plain map can't). */
export const lampFilter = Fn(({ depthTexture, bd3D, dp }: { depthTexture: CubeDepthTexture; bd3D: Node<'vec3'>; dp: Node<'float'> }) =>
  step(dp, (cubeTexture as unknown as (map: CubeDepthTexture, way: Node<'vec3'>) => Node<'vec4'>)(depthTexture, bd3D).r),
)

/**
 * The soft shadows of pcss.ts for a light with a plain shadow map (`BasicShadowMap`): what is worked
 * out and why is said there; the steps are the same, so are the numbers. A material with `roughShade` takes fewer samples.
 */
export const pcssFilter = Fn(({ depthTexture, shadowCoord, shadow }: FilterInputs, builder: NodeBuilder) => {
  const { roughShade: rough = false, shadeLoops = false } = builder.material as { roughShade?: boolean; shadeLoops?: boolean }
  const search = rough ? PCSS_ROUGH_SEARCH : PCSS_SEARCH
  const taps = rough ? PCSS_ROUGH_FILTER : PCSS_FILTER
  const size = reference('mapSize', 'vec2', shadow).setGroup(renderGroup) as unknown as Node<'vec2'>
  // (a count the compiler can't know, and always the one meant: `keepingLoops` in ../pcss.ts)
  const times = (n: number) => (shadeLoops ? int(min(float(n), size.x)) : n)
  const radius = reference('radius', 'float', shadow).setGroup(renderGroup) as unknown as Node<'float'>
  const map = new ShadowDepth(depthTexture)
  const depthAt = (uv: Node<'vec2'>) => map.sample(uv).level(0).r as unknown as Node<'float'>

  const at = vec3(shadowCoord.x, shadowCoord.y.oneMinus(), shadowCoord.z).toVar()
  const texel = vec2(1).div(size).toVar()
  const spot = pixelAt()
  const phi = fract(fract(spot.dot(vec2(0.06711056, 0.00583715))).mul(52.9829189))
    .mul(Math.PI * 2)
    .toVar()
  // the lit surface's own plane in the map
  const dx = dFdx(at).toVar()
  const dy = dFdy(at).toVar()
  const det = dx.x.mul(dy.y).sub(dx.y.mul(dy.x)).toVar()
  const lean = vec2(0).toVar()
  If(det.abs().greaterThan(1e-14), () => {
    lean.assign(vec2(dy.y.mul(dx.z).sub(dx.y.mul(dy.z)), dx.x.mul(dy.z).sub(dy.x.mul(dx.z))).div(det))
  })
  const plane = (off: Node<'vec2'>) => at.z.add(clamp(lean.dot(off), -PCSS_LEAN, PCSS_LEAN))
  const [c, s] = [Math.cos(PCSS_STEP), Math.sin(PCSS_STEP)]
  // (numbers go into a matrix by rows here, by columns in GLSL)
  const turn = mat2(c, -s, s, c)
  const first = vec2(phi.cos(), phi.sin()).toVar()
  const dir = first.toVar()
  const blockers = float(0).toVar()
  const count = float(0).toVar()
  Loop(times(search), ({ i }) => {
    const r = float(i).div(search - 1)
    const off = dir.mul(r).mul(r).mul(PCSS_MAX_TEXELS).mul(texel).toVar()
    dir.assign(turn.mul(dir))
    const d = depthAt(at.xy.add(off)).toVar()
    If(d.lessThan(plane(off)), () => {
      blockers.addAssign(d)
      count.addAssign(1)
    })
  })
  const lit = float(1).toVar()
  If(count.greaterThan(0), () => {
    const penumbra = clamp(at.z.sub(blockers.div(count)).mul(radius), 1, PCSS_MAX_TEXELS).toVar()
    const far = float(0).toVar()
    const wide = () => {
      dir.assign(first)
      Loop(times(taps), ({ i }) => {
        const r = float(i as Node<'int'>)
          .add(0.5)
          .div(taps)
          .sqrt()
        const off = dir.mul(r).mul(penumbra).mul(texel).toVar()
        dir.assign(turn.mul(dir))
        far.addAssign(step(plane(off), depthAt(at.xy.add(off))))
      })
      far.divAssign(taps)
    }
    if (rough) {
      wide()
      lit.assign(far)
      return
    }
    const close = smoothstep(2, 3, penumbra).oneMinus().toVar()
    const near = float(0).toVar()
    If(close.greaterThan(0), () => {
      const texels = at.xy.mul(size).sub(0.5).toVar()
      const f = fract(texels).toVar()
      const g = f.oneMinus().toVar()
      const base = floor(texels).toVar()
      const last = size.sub(1)
      const weights = (a: Node<'float'>, b: Node<'float'>) =>
        vec4(
          b.mul(b).mul(b),
          a.mul(a).mul(3).mul(a.negate().add(2)).oneMinus().add(3),
          b.mul(b).mul(3).mul(b.negate().add(2)).oneMinus().add(3),
          a.mul(a).mul(a),
        ).div(6)
      const wx = weights(f.x, g.x).toVar()
      const wy = weights(f.y, g.y).toVar()
      Loop(16, ({ i }) => {
        const y = int(i.div(4)).toVar()
        const x = int(i.sub(y.mul(4))).toVar()
        const cell = vec2(float(x).sub(1), float(y).sub(1)).toVar()
        const off = cell.sub(f).mul(texel).toVar()
        // (the middle of a texel, read whole: the map is not smoothed)
        const d = depthAt(clamp(base.add(cell), vec2(0), last).add(0.5).mul(texel))
        near.addAssign(
          part(wx, x)
            .mul(part(wy, y))
            .mul(step(plane(off), d)),
        )
      })
    })
    If(close.lessThan(1), wide)
    lit.assign(mix(far, near, close))
  })
  return lit
})
