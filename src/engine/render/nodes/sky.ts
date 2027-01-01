/** What stands at the back of the picture, made of nodes (TSL): the sky of SkyDome.ts and a room's backdrop, step by step as in their GLSL. */
import {
  atan,
  cos,
  cross,
  dot,
  exp,
  float,
  floor,
  Fn,
  fract,
  If,
  length,
  max,
  mix,
  mod,
  normalize,
  positionGeometry,
  sin,
  smoothstep,
  sqrt,
  textureSize,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import type { Color } from 'three'
import { NodeMaterial, type Node, type NodeBuilder } from 'three/webgpu'
import { BACKDROP, type BackdropUniforms } from '../RoomBackdrop'
import { SKY, type SkyDome } from '../SkyDome'
import type { Builder } from './builder'
import { pixelAt } from './pcss'
import { pictureOf } from './pictures'
import { colorOf, floatOf, mat4Of, vec2Of, vec3Of, vec4Of } from './uniforms'

type F = Node<'float'>
type V2 = Node<'vec2'>
type V3 = Node<'vec3'>
type V4 = Node<'vec4'>
type Uniforms = SkyDome['uniforms']

const { sun: S, moon: M, stars: A } = SKY
const rgb = (shared: { value: Color }): V3 => colorOf(shared) as unknown as V3

const hash = (p: V2): F => {
  const q = fract(vec3(p.x, p.y, p.x).mul(vec3(...SKY.hash.by))).toVar()
  q.addAssign(dot(q, q.yzx.add(SKY.hash.add)))
  return fract(q.x.add(q.y).mul(q.z))
}

const blot = (p: V2): F => {
  const i = floor(p).toVar()
  const f = fract(p).toVar()
  f.assign(f.mul(f).mul(f.mul(-2).add(3)))
  const at = (x: number, y: number) => hash(i.add(vec2(x, y)))
  return mix(mix(at(0, 0), at(1, 0), f.x), mix(at(0, 1), at(1, 1), f.x), f.y)
}

/** How bright a glow is so far from its middle. */
const glow = (of: typeof S.glow | typeof M.glow, far: F): F => {
  const [near, wide] = of
  return exp(far.negate().mul(near[1]))
    .mul(near[0])
    .add(exp(far.negate().mul(wide[1])).mul(wide[0]))
}

function starsIn(u: Uniforms, at: V2, [round, share]: readonly [number, number], size: F): F {
  const net = at.mul(round).div(SKY.turn).toVar()
  const cell = floor(net).toVar()
  cell.assign(vec2(mod(cell.x, round), cell.y))
  const seeded = (n: 0 | 1 | 2 | 3) => hash(cell.add(A.seeds[n]))
  const kind = seeded(0).toVar()
  const light = float(0).toVar()
  If(kind.lessThanEqual(share), () => {
    const off = fract(net).sub(vec2(seeded(1), seeded(2)).mul(A.place[1]).add(A.place[0]))
    const big = kind.div(share).toVar()
    const r = max(size.mul(big.mul(A.size[1]).mul(big).add(A.size[0])), floatOf(u.pixel).mul(A.least))
    const d = length(off).mul(SKY.turn).div(round).div(r).toVar()
    const pace = seeded(3).mul(A.pace[1]).add(A.pace[0])
    const twinkle = sin(floatOf(u.time).mul(pace).add(kind.mul(A.phase)))
      .mul(A.twinkle[1])
      .add(A.twinkle[0])
    light.assign(exp(d.negate().mul(d)).mul(big.mul(A.light[1]).mul(big).add(A.light[0])).mul(twinkle))
  })
  return light
}

function moonFace(u: Uniforms, p: V2, far: F): V3 {
  const z = sqrt(max(0, far.mul(far).oneMinus())).toVar()
  const turn = floatOf(u.moonAge).mul(SKY.turn).toVar()
  const lit = smoothstep(M.dusk[0], M.dusk[1], p.x.mul(sin(turn)).sub(z.mul(cos(turn))))
  const [large, small] = M.blots.map(([scale, off, share]) => blot(p.mul(scale).add(off)).mul(share))
  const seas = smoothstep(M.seas[0], M.seas[1], large!.add(small!))
  return vec3(...M.color)
    .mul(seas.mul(M.dark).oneMinus())
    .mul(z.mul(M.limb[1]).add(M.limb[0]))
    .mul(lit)
}

/** The clouds' picture is drawn into, and such a one lies the other way up where the first row is the highest (WebGPU). */
function cloudsAt(u: Uniforms, at: V2, builder: NodeBuilder): V4 {
  const clouds = pictureOf(u.clouds)
  const way = ((builder as Builder).isFlipY() ? at : vec2(at.x, at.y.oneMinus())).toVar()
  const near = vec2(SKY.clouds.tap)
    .div(vec2(textureSize(clouds as never) as unknown as V2))
    .toVar()
  // (its only level by name: in a branch the card can't tell which one a point needs)
  const read = (off: V2) => clouds.sample(way.add(off)).level(0)
  return read(near)
    .add(read(near.negate()))
    .add(read(vec2(near.x, near.y.negate())))
    .add(read(vec2(near.x.negate(), near.y)))
    .mul(0.25)
}

const skyColour = (u: Uniforms) =>
  Fn((_: unknown, builder: NodeBuilder) => {
    const corner = mat4Of(u.unproject).mul(vec4(positionGeometry.xy, 1, 1))
    const ray = normalize(varying(corner.xyz.div(corner.w).sub(vec3Of(u.eye))) as unknown as V3).toVar()
    const up = atan(ray.y, dot(vec2Of(u.forwardXZ), ray.xz))
      .sub(floatOf(u.horizonAngle))
      .toVar()
    const above = max(up, 0).toVar()
    const horizon = rgb(u.horizon)
    const pixel = floatOf(u.pixel)
    const sky = mix(rgb(u.zenith), horizon, exp(above.negate().div(floatOf(u.gradient)))).toVar()
    const veil = vec4(0, 0, 0, 1).toVar()
    If(up.greaterThan(0).and(floatOf(u.cloudy).greaterThan(0)), () => void veil.assign(cloudsAt(u, uv(), builder)))
    If(up.greaterThan(0).and(veil.a.greaterThan(SKY.clouds.shut)), () => {
      const sun = vec4Of(u.sunAt)
      If(sun.w.greaterThan(0), () => {
        const d = length(ray.sub(sun.xyz)).div(sun.w).toVar()
        const light = rgb(u.sunColor)
        sky.addAssign(light.mul(glow(S.glow, d)))
        const disc = smoothstep(S.edge, pixel.div(sun.w).add(1), d).oneMinus()
        sky.assign(mix(sky, mix(light, vec3(...S.white), S.whiter).mul(S.bright), disc.mul(smoothstep(S.veil[0], S.veil[1], veil.a))))
      })
      const hidden = float(0).toVar()
      const moon = vec4Of(u.moonAt)
      If(moon.w.greaterThan(0), () => {
        const off = ray.sub(moon.xyz).toVar()
        const far = length(off).div(moon.w).toVar()
        const light = rgb(u.moonColor)
        const full = cos(floatOf(u.moonAge).mul(SKY.turn)).mul(-0.5).add(0.5)
        sky.addAssign(light.mul(full).mul(glow(M.glow, far)))
        If(far.lessThan(M.reach), () => {
          const side = normalize(cross(moon.xyz, vec3(0, 1, 0))).toVar()
          const p = vec2(dot(off, side), dot(off, cross(side, moon.xyz)))
            .div(moon.w)
            .toVar()
          hidden.assign(smoothstep(pixel.mul(M.rim).div(moon.w).oneMinus(), 1, far).oneMinus())
          sky.addAssign(
            light
              .mul(moonFace(u, p, far))
              .mul(hidden)
              .mul(M.bright),
          )
        })
      })
      const stars = floatOf(u.stars)
      If(stars.greaterThan(0), () => {
        const at = vec2(atan(ray.x, ray.z).add(SKY.turn / 2), up).toVar()
        const size = floatOf(u.starSize)
        const light = starsIn(u, at, A.big, size).add(starsIn(u, at.add(vec2(0, A.off)), A.small, size.mul(A.smaller)).mul(A.less))
        sky.addAssign(
          vec3(...A.color)
            .mul(light)
            .mul(stars)
            .mul(hidden.oneMinus())
            .mul(smoothstep(0, A.low, up)),
        )
      })
    })
    sky.assign(sky.mul(veil.a).add(veil.rgb))
    sky.assign(mix(sky, horizon, floatOf(u.fog).mul(exp(above.negate().div(SKY.mist)))))
    return mix(sky, rgb(u.under), smoothstep(0, SKY.under, up.negate()))
  })() as unknown as V3

// (inside functions, both: a material's key goes by the nodes seen from outside, and a uniform among them is another node
// once it has been built, so the same shader would be compiled again for the next picture of another kind)
const backdropColour = (u: BackdropUniforms) =>
  Fn(() => {
    const at = uv()
    const d = at
      .sub(vec2(...BACKDROP.middle))
      .mul(vec2(...BACKDROP.stretch))
      .toVar()
    const c = mix(mix(rgb(u.bottom), rgb(u.top), smoothstep(0, 1, at.y)), rgb(u.glow), exp(dot(d, d).negate().mul(BACKDROP.fall)))
    const grain = fract(fract(dot(pixelAt(), vec2(...BACKDROP.noise.along))).mul(BACKDROP.noise.by)).sub(0.5)
    return c.mul(grain.mul(BACKDROP.grain).add(1))
  })() as unknown as V3

/** A quad over the whole picture, at the far plane: drawn where nothing stands in front, lit by nothing. */
function atTheBack(name: string, colour: V3): NodeMaterial {
  const material = new NodeMaterial()
  material.name = name
  material.depthWrite = false
  material.fog = false
  material.vertexNode = vec4(positionGeometry.xy, 1, 1)
  material.colorNode = colour
  return material
}

/** For the quad of `SkyDome`, by its own uniforms. */
export const skyNodes = (uniforms: Uniforms): NodeMaterial => atTheBack('sky', skyColour(uniforms))
/** For the quad of `RoomBackdrop`. */
export const backdropNodes = (uniforms: BackdropUniforms): NodeMaterial => atTheBack('room backdrop', backdropColour(uniforms))
