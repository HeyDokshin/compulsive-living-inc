import {
  atan,
  Break,
  diffuseColor,
  float,
  floor,
  Fn,
  fract,
  If,
  int,
  ivec2,
  length,
  Loop,
  max,
  mix,
  normalWorld,
  positionWorld,
  smoothstep,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import { PhongLightingModel, type Node, type NodeBuilder } from 'three/webgpu'
import { CLOUD_PERIOD } from '../cloudField'
import { CELL_LAMPS } from '../lampGrid'
import { RAYS, RINGS } from '../lampHorizon'
import type { SceneUniforms } from '../SceneUniforms'
import { MAX_LAMPS } from '../surfaceWeather'
import { pictureOf, volumeOf } from './pictures'
import { colorOf, floatOf, fourOf, intOf, vec2Of, vec3Of, vec4Of } from './uniforms'

/** What a lamp or the sun gives a point, as three hands it over. */
export interface Lit {
  lightDirection: Node<'vec3'>
  /** With its shadow in it. */
  lightColor: Node<'vec3'>
  lightNode: { light: { isDirectionalLight?: boolean }; colorNode: Node<'vec3'>; baseColorNode: Node<'vec3'> | null }
  reflectedLight: Gathered
}
export interface Gathered {
  directDiffuse: Node<'vec3'>
  indirectDiffuse: Node<'vec3'>
}
interface SkyLight {
  light?: { isHemisphereLight?: boolean }
  colorNode: Node<'vec3'>
  groundColorNode: Node<'vec3'>
  lightDirectionNode: Node<'vec3'>
}
/** What of the builder the light of a point is gathered in. */
interface Gathering {
  context: { irradiance: Node<'vec3'>; reflectedLight: Gathered }
  lightsNode: { getLightNodes(builder: NodeBuilder): SkyLight[] }
}
const Lambert = PhongLightingModel as unknown as new (specular: boolean) => {
  start(builder: NodeBuilder): void
  direct(lit: Lit, builder: NodeBuilder): void
  indirect(builder: NodeBuilder): void
}
const cloudHash = (at: Node<'vec2'>) => {
  const p = fract(at.mul(vec2(0.1031, 0.103))).toVar()
  p.addAssign(p.dot(p.yx.add(33.33)))
  return fract(p.x.add(p.y).mul(p.x))
}
const cloudNoise = Fn(([p]: [Node<'vec2'>]) => {
  const i = floor(p).toVar()
  const g = fract(p).toVar()
  const f = g.mul(g).mul(g.mul(-2).add(3)).toVar()
  const at = (x: number, y: number) => cloudHash(i.add(vec2(x, y)))
  return mix(mix(at(0, 0), at(1, 0), f.x), mix(at(0, 1), at(1, 1), f.x), f.y)
}).setLayout({ name: 'cloudNoise', type: 'float', inputs: [{ name: 'p', type: 'vec2' }] }) as unknown as (p: Node<'vec2'>) => Node<'float'>
/** One number of the four, or a column of a matrix, told by a number worked out in the shader. */
const slot = <T extends 'vec4' | 'mat4'>(of: Node<T>, i: Node<'int'>) =>
  (of as unknown as { element(i: Node<'int'>): Node<T extends 'mat4' ? 'vec4' : 'float'> }).element(i)

/**
 * How a soft thing out on the island is lit: three's Lambert with what `stylize` adds to it (gi/giShader.ts), and the lamps
 * of the evening (surfaceWeather.ts) with `outdoors`. Without snow and wet yet, and `lighting.lamps.mode` `all` lights nothing. One for
 * each shader made.
 */
export class IslandLight extends Lambert {
  /** What the clouds leave of the sun (0…1). */
  protected clouds: Node<'float'> = float(1)
  /**
   * What else reaches the point, added at the end. (Not straight to the light three gathers: that is set to nothing where it
   * is first asked for, and were that inside a branch, it would be set to nothing once more after it.)
   */
  protected given: Node<'vec3'> = vec3(0)

  constructor(
    protected readonly uniforms: SceneUniforms,
    private readonly outdoors: boolean,
  ) {
    super(false)
  }

  override start(builder: NodeBuilder): void {
    const { uCloudBase, uCloudAt, uCloudField, uCloudSlope, uClouds } = this.uniforms.gi
    this.clouds = float(1).toVar()
    this.given = vec3(0).toVar()
    If(floatOf(uCloudBase).greaterThan(0).and(floatOf(uClouds).greaterThan(0)), () => {
      const hit = positionWorld.xz.add(vec2Of(uCloudSlope).mul(floatOf(uCloudBase).sub(positionWorld.y)))
      const dark = pictureOf(uCloudField)
        .sample(hit.sub(vec2Of(uCloudAt)).div(CLOUD_PERIOD))
        .level(0).y
      this.clouds.assign(floatOf(uClouds).mul(dark).oneMinus())
    })
    super.start(builder)
  }

  override direct(lit: Lit, builder: NodeBuilder): void {
    super.direct(lit.lightNode.light.isDirectionalLight ? { ...lit, lightColor: lit.lightColor.mul(this.clouds).toVar() } : lit, builder)
  }

  override indirect(builder: NodeBuilder): void {
    const { reflectedLight } = (builder as unknown as Gathering).context
    // (worked out here, before any branch that asks for it)
    const n = normalWorld.toVar()
    this.oldClouds(reflectedLight)
    this.bounce(builder as unknown as Gathering & NodeBuilder, n)
    super.indirect(builder)
    if (this.outdoors) this.lamps(n)
    reflectedLight.indirectDiffuse.addAssign(this.given)
  }

  /** Where no clouds are drawn in the sky: broad soft shapes drifting over the ground. */
  private oldClouds({ directDiffuse }: Gathered): void {
    const { uCloudBase, uCloudAt, uClouds } = this.uniforms.gi
    const dimmed = float(1).toVar()
    If(floatOf(uCloudBase).lessThanEqual(0).and(floatOf(uClouds).greaterThan(0)), () => {
      const at = positionWorld.xz.sub(vec2Of(uCloudAt)).toVar()
      const cloud = cloudNoise(at.mul(0.06))
        .mul(0.68)
        .add(cloudNoise(at.mul(0.15).add(7.3)).mul(0.32))
      dimmed.assign(
        floatOf(uClouds)
          .mul(smoothstep(0.42, 0.66, cloud))
          .oneMinus(),
      )
    })
    directDiffuse.mulAssign(dimmed)
  }

  /** The sky's fill by how much of the sky the spot sees, the sun sent back to it by what stands around, and the lamps' light the same way. */
  private bounce(builder: Gathering & NodeBuilder, n: Node<'vec3'>): void {
    const { gi } = this.uniforms
    const { irradiance } = builder.context
    If(floatOf(gi.uGIOn).greaterThan(0.5), () => {
      const [a, b, blend] = [volumeOf(gi.uGIA), volumeOf(gi.uGIB), floatOf(gi.uGIMix)]
      const spot = positionWorld
        .add(n.mul(floatOf(gi.uGIBias)))
        .sub(vec3Of(gi.uGIOrigin))
        .toVar()
      const at = spot.mul(vec3Of(gi.uGIScale)).toVar()
      const seen = vec4(0).toVar()
      If(blend.lessThanEqual(0.001), () => void seen.assign(a.sample(at).level(0)))
        .ElseIf(blend.greaterThanEqual(0.999), () => void seen.assign(b.sample(at).level(0)))
        .Else(() => void seen.assign(mix(a.sample(at).level(0), b.sample(at).level(0), blend)))
      const face = max(n.y, 0).mul(0.85).oneMinus()
      If(floatOf(gi.uGIBent).greaterThan(0), () => {
        const step = floatOf(gi.uGIBentStep)
        const sky = (off: Node<'vec3'>) => {
          const p = spot.add(off).mul(vec3Of(gi.uGIScale))
          const open = float(0).toVar()
          If(blend.lessThan(0.5), () => void open.assign(a.sample(p).level(0).w)).Else(() => void open.assign(b.sample(p).level(0).w))
          return open
        }
        const along = (axis: Node<'vec3'>) => sky(axis.mul(step)).sub(sky(axis.mul(step).negate()))
        const lean = vec3(along(vec3(1, 0, 0)), along(vec3(0, 1, 0)), along(vec3(0, 0, 1)))
        const bent = n.add(lean.mul(floatOf(gi.uGIBent))).toVar()
        If(bent.dot(bent).greaterThan(1e-8), () => {
          const way = bent.normalize().toVar()
          for (const light of builder.lightsNode.getLightNodes(builder)) {
            if (!light.light?.isHemisphereLight) continue
            const more = way.sub(n).dot(light.lightDirectionNode).mul(0.5)
            irradiance.addAssign(light.colorNode.sub(light.groundColorNode).mul(more))
          }
        })
      })
      irradiance.mulAssign(mix(1, seen.w, floatOf(gi.uGISky)))
      irradiance.addAssign(seen.xyz.mul(colorOf(gi.uGISun)).mul(face))
    })
    If(floatOf(gi.uGILampsOn).greaterThan(0.5), () => {
      const at = positionWorld
        .add(n.mul(floatOf(gi.uGIBias)))
        .sub(vec3Of(gi.uGILampsOrigin))
        .mul(vec3Of(gi.uGILampsScale))
      const back = volumeOf(gi.uGILamps).sample(at).level(0).toVar()
      const spared = floatOf(gi.uGILampsFloor).mul(back.w).mul(max(n.y, 0)).oneMinus()
      irradiance.addAssign(back.xyz.mul(floatOf(gi.uGILampsGain).mul(spared)))
    })
  }

  /** The lamps of the island (`lampsOver` in surfaceWeather.ts): the few that matter most, or those that reach this pixel's cell of ground. */
  private lamps(n: Node<'vec3'>): void {
    const { weather } = this.uniforms
    const [grid, count] = [vec4Of(weather.uLampGrid), intOf(weather.uLampCount)]
    const lamp = (at: Node<'vec4'>, color: Node<'vec3'>, id: Node<'int'>) => {
      const way = at.xyz.sub(positionWorld).toVar()
      const far = length(way).toVar()
      const fade = max(far.div(at.w).oneMinus(), 0).toVar()
      If(fade.greaterThan(0), () => {
        fade.mulAssign(fade)
        If(id.lessThan(count), () => void fade.mulAssign(this.unhidden(way, at.w, id)))
        const face = max(n.dot(way.div(max(far, 1e-3))), 0)
          .mul(0.75)
          .add(0.25)
        this.given.addAssign(diffuseColor.rgb.mul(color).mul(fade.mul(face)))
      })
    }
    If(floatOf(weather.uWeatherOn).greaterThan(0.5), () => {
      If(grid.w.greaterThan(1.5), () => {
        const cell = pictureOf(weather.uLampCells).sample(positionWorld.xz.sub(grid.xy).mul(grid.z)).level(0).mul(255).toVar()
        Loop(CELL_LAMPS, ({ i }) => {
          const id = int(slot(cell, i as Node<'int'>).add(0.5))
            .sub(1)
            .toVar()
          If(id.lessThan(0), () => void Break())
          const data = pictureOf(weather.uLampData)
          lamp(data.load(ivec2(id, 0)).toVar(), data.load(ivec2(id, 1)).xyz, id)
        })
      }).ElseIf(grid.w.lessThan(0.5), () => {
        const [at, color] = [fourOf(weather.uLampAt, 4), fourOf(weather.uLampColor, 3)]
        Loop(MAX_LAMPS, ({ i }) => {
          const id = (i as Node<'int'>).toVar()
          If(id.greaterThanEqual(count), () => void Break())
          lamp(slot(at, id).toVar(), slot(color, id).xyz, id)
        })
      })
    })
  }

  /** How much of one of the first lamps the houses between leave (`outdoorVisibility` in lampHorizon.ts). */
  private unhidden(way: Node<'vec3'>, reach: Node<'float'>, id: Node<'int'>): Node<'float'> {
    const { uLampHorizon, uLampOcclusion } = this.uniforms.weather
    const far = length(way.xz).toVar()
    const left = float(1).toVar()
    If(floatOf(uLampOcclusion).greaterThan(0).and(far.greaterThanEqual(0.32)), () => {
      const a = atan(way.z.negate(), way.x.negate())
        .div(Math.PI * 2)
        .add(0.5 / RAYS)
      const v = max(
        far
          .sub(0.18)
          .div(reach)
          .sub(0.5 / RINGS),
        0,
      )
      const horizon = slot(pictureOf(uLampHorizon).sample(vec2(a, v)).level(0), id)
        .mul(2)
        .sub(1)
      const elevation = way.y.negate().div(length(way))
      left.assign(mix(1, smoothstep(-0.035, 0.006, elevation.sub(horizon)), floatOf(uLampOcclusion)))
    })
    return left
  }
}
