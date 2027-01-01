import { diffuseColor, float, If, max, mix, normalWorld, positionView, positionWorld, smoothstep, varyingProperty, vec3, vec4 } from 'three/tsl'
import { PhongLightingModel, PhysicalLightingModel, type Node, type NodeBuilder } from 'three/webgpu'
import { CLOUD_PERIOD } from '../cloudField'
import type { LampShade } from '../lampShade'
import type { SceneUniforms } from '../SceneUniforms'
import { lampsOver } from './lamps'
import { vNoise } from './noise'
import { pictureOf, volumeOf } from './pictures'
import { lampsOnWet, wetSky, wetSun, type Cover } from './surfaceWeather'
import { colorOf, floatOf, vec2Of, vec3Of } from './uniforms'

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
/** What the island adds to of a lighting model of three's (its typings tell less). */
interface Model {
  start(builder: NodeBuilder): void
  direct(lit: Lit, builder: NodeBuilder): void
  indirect(builder: NodeBuilder): void
}
// oxlint-disable-next-line typescript/no-explicit-any -- a mixin's constructor
type Made = new (...args: any[]) => Model
/** The lamps' light worked out at the corners (`lamps: 'vertex'`), on its way to the pixels. */
const cornerLamps = varyingProperty('vec3', 'vLampShade') as unknown as Node<'vec3'>

/** Once a corner, and as the ground under it is lit: for thin things in great numbers (see `LampShade`). */
export function lampsAtCorner(uniforms: SceneUniforms, world: Node<'vec3'>): void {
  const sum = vec3(0).toVar()
  lampsOver(uniforms, world, vec3(0, 1, 0), ({ color, fade, face }) => void sum.addAssign(color.mul(fade.mul(face))))
  cornerLamps.assign(sum)
}

/** What of a material its light has to know. */
export interface Taken {
  uniforms: SceneUniforms
  lamps: LampShade | false
  /** A petal, a leaf: how much of the sun behind glows through it (`thin` in style.ts); null: nothing. */
  thin: Node<'float'> | null
  /** Out in the weather: what that left of the point (the lamps go with it, `lamps` says nothing then); null: it takes none. */
  cover: Cover | null
}

/**
 * How a thing out on the island or in a room is lit: as three lights such a material, with what `stylize` adds to it
 * (gi/giShader.ts, lampShade.ts, surfaceWeather.ts). One for each shader made.
 */
const onIsland = <B extends Made>(Base: B) =>
  class extends Base {
    taken!: Taken
    /** What the clouds leave of the sun (0…1). */
    clouds: Node<'float'> = float(1)
    /**
     * What else reaches the point, added at the end. (Not straight to the light three gathers: that is set to nothing where it
     * is first asked for, and were that inside a branch, it would be set to nothing once more after it.)
     */
    given: Node<'vec3'> = vec3(0)

    override start(builder: NodeBuilder): void {
      const { uCloudBase, uCloudAt, uCloudField, uCloudSlope, uClouds } = this.taken.uniforms.gi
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
      if (!lit.lightNode.light.isDirectionalLight) return super.direct(lit, builder)
      const lightColor = lit.lightColor.mul(this.clouds).toVar()
      super.direct({ ...lit, lightColor }, builder)
      this.sunToo(lightColor, lit.lightDirection)
      const { thin, cover, uniforms } = this.taken
      if (cover) wetSun(uniforms, cover, lightColor, lit.lightDirection, (light) => void this.given.addAssign(light))
      if (!thin) return
      const through = positionView.normalize().dot(lit.lightDirection).clamp().pow(2)
      this.given.addAssign(diffuseColor.rgb.mul(lightColor).mul(thin.mul(through.mul(0.3).add(0.05))))
    }

    /** What else the sun does to the spot (`color`: what of it reaches the spot, `way` to it). */
    sunToo(_color: Node<'vec3'>, _way: Node<'vec3'>): void {}

    override indirect(builder: NodeBuilder): void {
      const { reflectedLight } = (builder as unknown as Gathering).context
      // (worked out here, before any branch that asks for it)
      const n = normalWorld.toVar()
      this.oldClouds(reflectedLight)
      this.bounce(builder as unknown as Gathering & NodeBuilder, n)
      super.indirect(builder)
      const { uniforms, lamps, cover } = this.taken
      const color = diffuseColor.rgb
      if (cover) {
        reflectedLight.directDiffuse.mulAssign(cover.focus)
        wetSky(uniforms, cover, (light) => void this.given.addAssign(light))
        lampsOnWet(uniforms, cover, (light) => void this.given.addAssign(light))
      } else if (lamps === 'vertex') this.given.addAssign(color.mul(cornerLamps))
      else if (lamps === 'pixel') lampsOver(uniforms, positionWorld, n, (ray) => void this.given.addAssign(color.mul(ray.color).mul(ray.fade.mul(ray.face))))
      reflectedLight.indirectDiffuse.addAssign(this.given)
    }

    /** Where no clouds are drawn in the sky: broad soft shapes drifting over the ground. */
    oldClouds({ directDiffuse }: Gathered): void {
      const { uCloudBase, uCloudAt, uClouds } = this.taken.uniforms.gi
      const dimmed = float(1).toVar()
      If(floatOf(uCloudBase).lessThanEqual(0).and(floatOf(uClouds).greaterThan(0)), () => {
        const at = positionWorld.xz.sub(vec2Of(uCloudAt)).toVar()
        const cloud = vNoise(at.mul(0.06))
          .mul(0.68)
          .add(vNoise(at.mul(0.15).add(7.3)).mul(0.32))
        dimmed.assign(
          floatOf(uClouds)
            .mul(smoothstep(0.42, 0.66, cloud))
            .oneMinus(),
        )
      })
      directDiffuse.mulAssign(dimmed)
    }

    /** The sky's fill by how much of the sky the spot sees, the sun sent back to it by what stands around, and the lamps' light the same way. */
    bounce(builder: Gathering & NodeBuilder, n: Node<'vec3'>): void {
      const { gi } = this.taken.uniforms
      const { irradiance } = builder.context
      // (three sets it to nothing where it is first asked for: with no light from the sky at all that would be inside the branch)
      irradiance.addAssign(vec3(0))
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
  }

/** Of a soft thing (`lambert`). */
export class IslandLight extends onIsland(PhongLightingModel as unknown as Made) {
  constructor(taken: Taken) {
    super(false)
    this.taken = taken
  }
}

/** Of one with a gloss (`standard`, `physical`); `features` as three's own model takes them. */
export class IslandGloss extends onIsland(PhysicalLightingModel as unknown as Made) {
  constructor(taken: Taken, ...features: boolean[]) {
    super(...features)
    this.taken = taken
  }
}
