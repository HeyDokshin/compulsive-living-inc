import {
  attribute,
  cameraViewMatrix,
  cross,
  dFdx,
  dFdy,
  diffuseColor,
  dot,
  faceDirection,
  float,
  getShIrradianceAt,
  If,
  lightPosition,
  lightTargetPosition,
  max,
  min,
  mix,
  modelWorldMatrix,
  normalLocal,
  normalView,
  normalWorld,
  positionLocal,
  positionView,
  positionWorld,
  select,
  sign,
  smoothstep,
  step,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import type { Light } from 'three'
import type { Node, NodeBuilder } from 'three/webgpu'
import type { Level } from '../ground/kinds'
import type { SceneUniforms } from '../SceneUniforms'
import { groundBlend, groundLitter } from './groundBlend'
import { groundMaterials, sidesOf } from './groundMaterials'
import { groundSnow, groundSnowLie, knowsSnow, type Snowed, type Spot } from './groundSnow'
import { groundFrost } from './groundWet'
import { IslandLight, type Gathered } from './light'
import { IslandLambertMaterial, stylizeNodes } from './material'
import { snowSlab, snowTop } from './snowCover'
import { floatOf } from './uniforms'

/**
 * The island's ground as nodes (terrainMaterial.ts): so far in dry weather, by level (`Clear`, `Snow` of ground/kinds.ts), its
 * plain land alone or its banks too. Shores, puddles and lamps are not in it.
 */
type F = Node<'float'>
type V2 = Node<'vec2'>
type V3 = Node<'vec3'>

const ofCorner = {
  bank: attribute('bank', 'float') as unknown as F,
  detail: attribute('detail', 'float') as unknown as F,
  pair: attribute('groundPair', 'vec2') as unknown as V2,
  wet: attribute('wetness', 'vec2') as unknown as V2,
  normal: attribute('normal', 'vec3') as unknown as V3,
}
const passed = <T extends 'float' | 'vec2' | 'vec3'>(node: Node<T>) => varying(node) as unknown as Node<T>
const ofPixel = {
  bank: passed(ofCorner.bank),
  detail: passed(ofCorner.detail),
  pair: passed(ofCorner.pair),
  normal: passed(ofCorner.normal),
  color: passed(attribute('color', 'vec3') as unknown as V3),
  color2: passed(attribute('color2', 'vec3') as unknown as V3),
}
const inView = (v: V3): V3 => cameraViewMatrix.mul(vec4(v, 0)).xyz

interface SkyLight {
  light?: { isHemisphereLight?: boolean; isLightProbe?: boolean }
  colorNode: V3
  lightProbe: Parameters<typeof getShIrradianceAt>[1]
}

/** How light goes round in snow, and what it keeps off the spot (the first half of `GROUND_LIGHTS`). */
class SnowLight extends IslandLight {
  constructor(
    uniforms: SceneUniforms,
    private readonly snowed: Snowed,
  ) {
    super({ uniforms, lamps: false, thin: null, cover: null })
  }

  override indirect(builder: NodeBuilder): void {
    super.indirect(builder)
    const { reflectedLight } = (builder as unknown as { context: { reflectedLight: Gathered } }).context
    const { dark, open, factor } = this.snowed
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
      shade.assign(mix(shade, vec3(1, 0.985, 1.07).mul(bright), floatOf(this.taken.uniforms.terrain.uSnowNeutral)))
      kept.assign(mix(kept, shade.add(vec3(0.03, 0.032, 0.036).mul(diffuseColor.rgb)), factor))
    })
    reflectedLight.indirectDiffuse.assign(kept)
  }
}

export class IslandGround extends IslandLambertMaterial {
  level: Level = 0
  /** Level land off the banks alone (`plainFirst`): its materials are seen from above. */
  plain = false
  private snowed: Snowed | null = null

  override customProgramCacheKey(): string {
    return `${super.customProgramCacheKey()}|ground:${this.level}${this.plain ? 'p' : ''}`
  }

  /** Winter: snow lies in slabs on what faces up, raised by its depth, the rim's slope tilting the normal. */
  override setupShape(): void {
    const { uniforms, level } = this
    if (!uniforms || !knowsSnow(level)) return
    const [snow, depth] = [floatOf(uniforms.snow.uSnow), floatOf(uniforms.snow.uSnowDepth)]
    const { bank, detail, pair, wet, normal } = ofCorner
    // (what is set inside a branch alone is lost without a word)
    const [at, tilted] = [positionLocal.toVar(), normalLocal.toVar()]
    const side = (slot: F) => step(0.6, slot.add(0.5).fract())
    If(snow.greaterThan(0).and(depth.greaterThan(0)), () => {
      const down = bank.sub(1)
      const earth = down
        .div(0.02)
        .clamp()
        .mul(mix(side(detail), side(pair.x), pair.y))
      const up = smoothstep(0.3, 0.75, normal.y)
        .mul(smoothstep(0.04, 0.2, wet.y).oneMinus())
        .mul(smoothstep(0.05, 0.3, earth).oneMinus())
        .toVar()
      If(up.greaterThan(0).and(wet.x.lessThanEqual(0)), () => {
        const xz = modelWorldMatrix.mul(vec4(at, 1)).xz.toVar()
        const d = depth
          .mul(min(1, snow.mul(1.5)))
          .mul(up)
          .toVar()
        const lean = min(0.42, max(0, down).mul(floatOf(uniforms.terrain.uBankLean)))
        const off = snowTop(xz, normal, lean).sub(xz).toVar()
        const high = (x: number, z: number) => {
          const spot = xz.add(vec2(x, z)).toVar()
          return snowSlab(uniforms, spot, spot.add(off).toVar()).toVar()
        }
        const e = 0.3
        const here = high(0, 0)
        const slope = vec2(high(e, 0).sub(high(-e, 0)), high(0, e).sub(high(0, -e))).mul(d.div(2 * e))
        at.y.addAssign(here.mul(d))
        tilted.assign(tilted.sub(vec3(slope.x, 0, slope.y)).normalize())
      })
    })
    positionLocal.assign(at)
    normalLocal.assign(tilted)
  }

  override setupDiffuseColor(builder: NodeBuilder): void {
    super.setupDiffuseColor(builder)
    this.snowed = null
    const { uniforms, level, plain } = this
    if (!uniforms) return
    const { terrain } = uniforms
    const at = positionWorld.toVar()
    const normal = ofPixel.normal.normalize().toVar()
    const bank = plain ? null : ofPixel.bank.toVar()
    const spot: Spot = { uniforms, level, at, normal, wet: null, bank }
    const lie = groundSnowLie(spot)
    const sides = plain ? null : sidesOf(normal)
    const materials = groundMaterials(uniforms, at, sides)
    // (off the banks the snow is seen from above, however steep it lies)
    const ofCrust = bank && sides ? (select(bank.greaterThan(0.5), sides, vec3(0, 1, 0)) as unknown as V3) : null
    const pair = { slots: vec2(ofPixel.detail, ofPixel.pair.x), share: ofPixel.pair.y, colors: [ofPixel.color, ofPixel.color2] as [V3, V3] }
    const ground = groundBlend(spot, lie, pair, materials)
    groundLitter(spot, lie, ground, materials)
    const { lightsNode } = builder as unknown as { lightsNode: { getLights(): Light[] } }
    const sun = lightsNode.getLights().find((l) => (l as { isDirectionalLight?: boolean }).isDirectionalLight)
    const snowed = groundSnow(spot, lie, {
      color: groundFrost(spot, lie, ground.color),
      relief: ground.relief,
      bump: ground.bump,
      sun: sun ? (lightPosition(sun).sub(lightTargetPosition(sun)).normalize() as unknown as V3) : vec3(0, 1, 0),
      crust: () => materials.of(floatOf(terrain.uCrustSlot), undefined, ofCrust),
      puddle: float(0),
      damp: float(0),
    })
    diffuseColor.rgb.assign(snowed.color)
    this.relief(uniforms, snowed, ground.drawn)
    this.snowed = knowsSnow(level) ? snowed : null
  }

  /** The materials' own relief and the snow's shape (`GROUND_NORMALS`). */
  private relief({ terrain }: SceneUniforms, { bump, factor, slope }: Snowed, drawn: F): void {
    const normal = normalView.toVar()
    const strength = floatOf(terrain.uDetailBump)
    const drawnBy = floatOf(terrain.uDetailNormalsOn).greaterThan(0.5)
    // (asked of every pixel, before any branch)
    const rises = vec2(dFdx(drawn), dFdy(drawn)).toVar()
    const [dpx, dpy] = [dFdx(positionView).toVar(), dFdy(positionView).toVar()]
    If(strength.greaterThan(0).and(drawnBy), () => void normal.assign(normal.add(inView(bump).mul(strength)).normalize()))
    if (knowsSnow(this.level))
      If(factor.greaterThan(0), () => {
        const lean = inView(slope).toVar()
        normal.assign(normal.sub(lean.sub(normal.mul(dot(lean, normal))).mul(factor)).normalize())
      })
    If(strength.greaterThan(0), () => {
      const dh = rises.mul(strength.mul(factor.oneMinus())).toVar()
      If(dh.x.abs().add(dh.y.abs()).greaterThan(1e-5), () => {
        const [sx, sy] = [dpx.normalize().toVar(), dpy.normalize().toVar()]
        const [r1, r2] = [cross(sy, normal).toVar(), cross(normal, sx).toVar()]
        const det = dot(sx, r1).mul(faceDirection).toVar()
        normal.assign(
          det
            .abs()
            .mul(normal)
            .sub(sign(det).mul(dh.x.mul(r1).add(dh.y.mul(r2))))
            .normalize(),
        )
      })
    })
    normalView.assign(normal)
    normalWorld.assign(vec4(normal, 0).mul(cameraViewMatrix).xyz)
  }

  override setupLightingModel(): ReturnType<IslandLambertMaterial['setupLightingModel']> {
    const { uniforms, snowed } = this
    if (!uniforms || !snowed) return super.setupLightingModel()
    return new SnowLight(uniforms, snowed) as unknown as ReturnType<IslandLambertMaterial['setupLightingModel']>
  }
}

export function groundNodes(uniforms: SceneUniforms, level: Level, plain: boolean): IslandGround {
  return Object.assign(stylizeNodes(uniforms, new IslandGround(), { lamps: false }), { level, plain })
}
