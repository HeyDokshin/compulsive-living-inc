import {
  cameraViewMatrix,
  diffuseColor,
  dot,
  getShIrradianceAt,
  If,
  max,
  mix,
  normalView,
  normalWorld,
  positionViewDirection,
  reflect,
  smoothstep,
  vec3,
  vec4,
} from 'three/tsl'
import type { Node, NodeBuilder } from 'three/webgpu'
import { knowsSnow, type Snowed, type Spot } from './groundSnow'
import { knowsWet } from './groundWet'
import { IslandLight, type Gathered } from './light'
import { tNoise } from './noise'
import { mirroredLamps, wetHighlight } from './surfaceWeather'
import { floatOf, numbersOf } from './uniforms'

/** The light on the ground as nodes: what ground/lights.ts adds after the lights (`GROUND_LIGHTS`), line for line. */
type F = Node<'float'>
type V3 = Node<'vec3'>

interface SkyLight {
  light?: { isHemisphereLight?: boolean; isLightProbe?: boolean }
  colorNode: V3
  lightProbe: Parameters<typeof getShIrradianceAt>[1]
}

/** Snow and wet as the spot has them; `variance`: how much its normal turns within the pixel (`wetVariance`). */
export interface LitSpot extends Spot {
  snowed: Snowed
  variance: F
}

/** Has this ground anything of its own for the light to know: snow on it, or water on it or near it? */
export const shines = ({ level, wet }: Pick<Spot, 'level' | 'wet'>): boolean => knowsSnow(level) || knowsWet(level) || wet !== null

export class GroundLight extends IslandLight {
  /** What shines on the wet, and the lamps: added last, for the snow does nothing to it. */
  private shine: V3 = vec3(0)

  constructor(private readonly spot: LitSpot) {
    super({ uniforms: spot.uniforms, lamps: false, thin: null, cover: null })
  }

  override start(builder: NodeBuilder): void {
    this.shine = vec3(0).toVar()
    super.start(builder)
  }

  /** Soaked earth shines: grains of it catch the sun. */
  private get soaked(): Node<'bool'> {
    const { snowed, uniforms } = this.spot
    return snowed.damp.greaterThan(0).and(floatOf(uniforms.weather.uWeatherDetail).greaterThan(0.5))
  }

  /** (of every sun there is; the GLSL knows the last alone, and the island has one) */
  override sunToo(color: V3, way: V3): void {
    const { level, wet, snowed, variance, uniforms } = this.spot
    if (!wet && !knowsWet(level)) return
    const near = dot(normalView, way.add(positionViewDirection).normalize()).toVar()
    const catches = (power: number, by: F) => void this.shine.addAssign(color.mul(wetHighlight(near, power, variance).mul(by)))
    // the ribbon of wet sand right above the waterline catches warm low-angle sunlight
    if (wet)
      If(wet.y.greaterThan(0.04).and(wet.x.lessThanEqual(0.02)).and(snowed.factor.lessThan(0.5)), () =>
        catches(42, wet.y.mul(floatOf(uniforms.waterLight.uIce).oneMinus()).mul(0.12)),
      )
    if (knowsWet(level)) If(snowed.puddle.greaterThan(0), () => catches(160, snowed.puddle.mul(0.8)))
    If(this.soaked, () => catches(26, snowed.damp.mul(floatOf(uniforms.weather.uWetSheen)).mul(0.22)))
  }

  override indirect(builder: NodeBuilder): void {
    super.indirect(builder)
    const { level, wet } = this.spot
    const { reflectedLight } = (builder as unknown as { context: { reflectedLight: Gathered } }).context
    if (knowsSnow(level)) this.inSnow(builder, reflectedLight)
    if (wet || knowsWet(level)) this.sky()
    if (knowsWet(level)) this.lamps()
    reflectedLight.indirectDiffuse.addAssign(this.shine)
  }

  /** How light goes round in snow, and what it keeps off the spot. */
  private inSnow(builder: NodeBuilder, reflectedLight: Gathered): void {
    const { snowed, uniforms } = this.spot
    const { dark, open, factor } = snowed
    reflectedLight.directDiffuse.mulAssign(dark.mul(0.85).oneMinus().mul(open.mul(0.5).add(0.5)))
    const kept = reflectedLight.indirectDiffuse.mul(open).toVar()
    // (the sky straight overhead)
    const { lightsNode } = builder as unknown as { lightsNode: { getLightNodes(b: NodeBuilder): SkyLight[] } }
    const over = lightsNode.getLightNodes(builder)
    If(factor.greaterThan(0), () => {
      const LUMA = vec3(0.3, 0.5, 0.2)
      const sky = vec3(1e-4).toVar()
      for (const { light, colorNode, lightProbe } of over) {
        if (light?.isHemisphereLight) sky.addAssign(colorNode)
        if (light?.isLightProbe) sky.addAssign(max(getShIrradianceAt(vec3(0, 1, 0), lightProbe) as unknown as V3, vec3(0)))
      }
      const up = normalWorld.y.clamp().toVar()
      const shade = kept.mul(up.mul(0.28).add(0.72)).toVar()
      const bright = dot(shade, LUMA).toVar()
      shade.assign(mix(sky.mul(bright.div(dot(sky, LUMA))), shade, up.mul(up)))
      shade.assign(mix(shade, vec3(1, 0.985, 1.07).mul(bright), floatOf(uniforms.terrain.uSnowNeutral)))
      kept.assign(mix(kept, shade.add(vec3(0.03, 0.032, 0.036).mul(diffuseColor.rgb)), factor))
    })
    reflectedLight.indirectDiffuse.assign(kept)
  }

  /** The sky in puddles, however dim the light on them: bright clouds between darker ones, broken by the rings; and a little of it on soaked earth. */
  private sky(): void {
    const { level, at, snowed, uniforms } = this.spot
    const { puddle, damp } = snowed
    const { weather, noise, style } = uniforms
    const mirrored = numbersOf(weather.uPuddleSky).xyz
    const aside = dot(normalView, positionViewDirection).clamp().oneMinus().toVar()
    if (knowsWet(level))
      If(puddle.greaterThan(0), () => {
        const seen = vec4(reflect(positionViewDirection.negate(), normalView), 0).mul(cameraViewMatrix).xyz.normalize().toVar()
        const slant = aside.pow(4).mul(0.94).add(0.06)
        const sky = at.xz
          .mul(0.34)
          .add(seen.xz.div(max(seen.y, 0.2)).mul(1.6))
          .add(floatOf(style.uTime).mul(0.03))
          .toVar()
        const cloud = smoothstep(
          0.3,
          0.75,
          tNoise(noise.uNoise, sky)
            .mul(0.7)
            .add(tNoise(noise.uNoise, sky.mul(2.3).add(4)).mul(0.3)),
        )
        this.shine.addAssign(mirrored.mul(cloud.mul(0.2).add(0.05).add(slant.mul(0.6)).mul(puddle)))
      })
    If(this.soaked, () => void this.shine.addAssign(mirrored.mul(aside.pow(3).mul(damp).mul(floatOf(weather.uWetSheen)).mul(0.35))))
  }

  /** The lamps: standing water draws the lamp itself, soaked ground a broad sheen. */
  private lamps(): void {
    const { snowed, variance, uniforms } = this.spot
    const { puddle, damp } = snowed
    const wet = { shine: max(puddle.mul(1.3), damp.mul(0.7)), power: mix(40, 190, puddle).toVar(), variance }
    mirroredLamps(uniforms, normalWorld, wet, (light) => void this.shine.addAssign(light), true)
  }
}
