/** A tree made of nodes (TSL): what leafMaterial.ts makes of GLSL. Reached by `import()` only, see render/nodeMaterials.ts. */
import {
  abs,
  attribute,
  cameraProjectionMatrix,
  cameraViewMatrix,
  dFdx,
  dFdy,
  diffuseColor,
  Discard,
  dot,
  faceDirection,
  float,
  floor,
  fract,
  If,
  length,
  mat3,
  materialReference,
  max,
  min,
  mix,
  modelWorldMatrix,
  normalLocal,
  normalView,
  normalViewGeometry,
  positionGeometry,
  positionLocal,
  positionView,
  positionViewDirection,
  sin,
  smoothstep,
  uv,
  varying,
  varyingProperty,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import type { Material } from 'three'
import type { PhongLightingModel, Node, NodeBuilder } from 'three/webgpu'
import { fadeNoise } from '../render/ditherNoise'
import { sightWindow } from '../render/lodTransition'
import { bentView } from '../render/nodes/bend'
import { IslandLight, type Lit, type Taken } from '../render/nodes/light'
import { column, instanceMatrix, instanceNumbers, IslandLambertMaterial, stylizeNodes } from '../render/nodes/material'
import { noise3 } from '../render/nodes/noise'
import { pixelAt } from '../render/nodes/pcss'
import { pictureOf } from '../render/nodes/pictures'
import { snowLies, type SnowOn } from '../render/nodes/surfaceWeather'
import { windGust } from '../render/nodes/sway'
import { floatOf, numbersOf, vec2Of, vec3Of, vec4Of } from '../render/nodes/uniforms'
import type { SceneUniforms } from '../render/SceneUniforms'
import { BOUGH, CROWN_BEND, WIND_DELAY, WIND_DIR } from '../render/wind'
import { treeOf, type TreeRecipe } from './leafMaterial'
import type { TreeLooks } from './treeLooks'
import {
  barkRelief,
  fineness,
  leafClump,
  leafKeep,
  leafLook,
  leafNoise,
  leafVeins,
  LUMA,
  mossed,
  pressed,
  sunThrough,
  treeBump,
  type F,
  type V2,
  type V3,
  type V4,
} from './leafNodeParts'
import { FULL_WITHIN, LEAF_OUT, SNOW_HIGH } from './leafShader'

/** Holes in the picture of it: on its way to another copy, or opened round who is followed (`transitionMaterial`). */
type Holes = 'fade' | 'window'

/** What the corners of a tree hand over to its pixels. */
const at = varyingProperty('vec3', 'vLeafAt') as unknown as V3
const crown = varyingProperty('vec4', 'vCrown') as unknown as V4
/** The side of the trunk (−1…1), how near the single leaves are out, the broad patches. */
const about = varyingProperty('vec3', 'vLeafAbout') as unknown as V3
const leafAt = varyingProperty('vec3', 'vLeafUv') as unknown as V3
const look = varyingProperty('vec4', 'vLeafLook') as unknown as V4

/** The material's own colour: how bright its picture is drawn. */
const plainColour = (): V3 => vec3(materialReference('color', 'color') as unknown as V3)

/** What is worked out for a pixel's colour and asked for by its normal and its light. */
interface Seen {
  leaf: F
  thin: F
  fine: F
  bark: V4
  dx: V3
  dy: V3
}

class LeafLight extends IslandLight {
  constructor(
    private readonly tree: TreeRecipe,
    private readonly seen: Seen,
    taken: Taken,
  ) {
    super(taken)
  }

  override direct(lit: Lit, builder: NodeBuilder): void {
    super.direct(lit, builder)
    if (!lit.lightNode.light.isDirectionalLight) return
    const { leaf, thin } = this.seen
    const color = diffuseColor.rgb
    If(leaf.greaterThan(0), () => {
      // a leaf turned from the sun is lit through (where the sun reaches it at all)
      const turned = dot(normalView, lit.lightDirection).toVar()
      const glow = max(turned.negate(), 0).mul(0.34).add(abs(turned).oneMinus().mul(0.12))
      const near = mix(0.4, 1, about.y)
      this.given.addAssign(
        lit.lightColor
          .mul(this.clouds)
          .mul(color.mul(vec3(1.06, 1.1, 0.72)).div(Math.PI))
          .mul(glow.mul(leaf).mul(near)),
      )
      const strong = floatOf(this.taken.uniforms.style.uFoliageLight)
      If(strong.greaterThan(0), () => {
        const sun = lit.lightNode.baseColorNode ?? lit.lightNode.colorNode
        const through = sunThrough(this.tree.own, color, thin, normalView, positionViewDirection, lit.lightDirection)
        this.given.addAssign(through.mul(sun).mul(this.clouds).mul(leaf).mul(strong))
      })
    })
  }
}

class TreeMaterial extends IslandLambertMaterial {
  override readonly numbersAreColour = false
  tree: TreeRecipe | null = null
  holes: Holes | null = null
  private seen: Seen | null = null

  override customProgramCacheKey(): string {
    const { cards, map, normalMap } = this.tree ?? {}
    return `${super.customProgramCacheKey()}|tree:${cards ? 'leaves' : 'crown'}:${map ? 1 : 0}:${normalMap ? 1 : 0}:${this.holes ?? ''}`
  }

  /** How much of the crown is open round who is followed, at a point of it (0…1), as it is seen. */
  private open(seen: V4): F {
    const sight = vec4Of(sightWindow)
    const off = seen.xy.div(seen.w).sub(sight.xy).mul(vec2(sight.z, 1)).mul(sight.w)
    return smoothstep(0.85, 1.9, length(off)).oneMinus()
  }

  override setupShape(many: boolean): void {
    const [{ style, noise }, tree] = [this.uniforms!, this.tree!]
    const { cards, own } = tree
    const grown = attribute('crown', 'vec4') as unknown as V4
    crown.assign(grown)
    const place = many ? instanceMatrix : null
    const turned = (v: V3) => modelWorldMatrix.mul(place ? place.mul(vec4(v, 0)) : vec4(v, 0)).xyz
    const stands = (place ? modelWorldMatrix.mul(column(place, 3)).xyz : column(modelWorldMatrix as unknown as Node<'mat4'>, 3).xyz).toVar()
    const snow = snowLies(this.uniforms!, grown.y.mul(2).sub(1), stands.xz).mul(grown.x).toVar()
    const foot = turned(positionGeometry).xz.toVar()
    const side = dot(foot.div(max(1e-4, length(foot))), vec2Of(style.uNoon))
    const out = vec2Of(style.uLeafCards)
    const middle = vec3Of(style.uCurveCenter)
    const near = (cards ? float(1) : out.x.mul(smoothstep(out.y.mul(FULL_WITHIN), out.y, length(stands.xz.sub(middle.xz))).oneMinus())).toVar()
    const root = (cards ? (attribute('leafRoot', 'vec3') as unknown as V3) : positionGeometry).toVar()
    const leaf = cards ? (attribute('leafUv', 'vec4') as unknown as V4) : null
    if (leaf) leafAt.assign(vec3(leaf.x.mul(2).sub(1), leaf.y, leaf.z))
    if (place && (cards || this.holes === 'window')) {
      // where the crown opens round someone behind it, its leaves go whole, one after another, and only there
      const seen = cameraProjectionMatrix.mul(vec4(bentView(style, modelWorldMatrix.mul(place.mul(vec4(root, 1))).xyz), 1)).toVar()
      const opens = instanceNumbers.x.mul(this.open(seen))
      if (leaf)
        near.assign(
          smoothstep(
            0,
            LEAF_OUT,
            opens
              .oneMinus()
              .mul(instanceNumbers.y)
              .mul(1 + LEAF_OUT)
              .sub(fract(leaf.z.mul(13.7))),
          ),
        )
      else near.mulAssign(opens.oneMinus())
    }
    const patchy = noise3(noise.uNoise, root.mul(0.21).add(3.1).toVar()).toVar()
    if (leaf) {
      const soft = plainColour().toVar()
      if (tree.map) soft.mulAssign(pictureOf(tree.map).sample(uv()).level(3).rgb)
      look.assign(leafLook(own, soft, leaf.z, patchy, grown.zw))
      const fill = floatOf(own.uLeafFill)
      If(fill.lessThan(1), () => {
        If(leafClump(root).greaterThan(leafKeep(fill)), () => void near.assign(0))
      })
      // (where the snow is deep they lie pressed under it: it is lumpy with them)
      positionLocal.assign(root.add(positionLocal.sub(root).mul(near.mul(snow.mul(0.42).oneMinus()))))
    }
    // snow has a thickness: what it lies on is lifted by it, so its edge is a soft step and not a line
    positionLocal.y.addAssign(snow.mul(SNOW_HIGH))
    at.assign(root)
    about.assign(vec3(side, near, patchy))
    if (place) this.lean(place, stands.xz, root, near, leaf)
  }

  /** The wind and what shakes the tree (see TREE_VERTEX). */
  private lean(place: Node<'mat4'>, anchor: V2, root: V3, near: F, leaf: V4 | null): void {
    const { style } = this.uniforms!
    const [time, wind] = [floatOf(style.uTime), floatOf(style.uWind)]
    const gustAt = (more: number) => windGust(style, anchor, root.y.mul(-0.03).add(WIND_DELAY.crowns + 0.5 + more) as unknown as F)
    const gust = gustAt(0).toVar()
    const tier = smoothstep(6, 26, root.y).toVar()
    const lean = gust.add(gust.sub(gustAt(BOUGH.lag)).mul(BOUGH.spring)).mul(mix(BOUGH.stiff, BOUGH.give, tier))
    const flutter = sin(time.mul(tier.mul(1.6).add(2.3)).add(anchor.x.mul(0.7)).add(anchor.y.mul(0.5)).add(root.y.mul(0.16)))
    const bend = max(root.y, 0).mul(smoothstep(0, 12, root.y))
    const second = column(place, 1).xyz
    const size = max(length(second), 1e-5).toVar()
    const turn = mat3(place)
    const back = (v: V3) => v.mul(turn).div(size)
    const still = flutter.mul(gust.add(0.3)).mul(tier.mul(0.8).add(0.6)).mul(0.006).add(CROWN_BEND.still)
    const over = numbersOf(style.uGust).w.mul(CROWN_BEND.gust).mul(lean).add(still)
    positionLocal.addAssign(
      back(vec3(WIND_DIR[0], 0, WIND_DIR[1]))
        .mul(bend)
        .mul(over)
        .mul(wind),
    )
    // leaning, it bends; falling, it goes stiff, as it is
    const up = second.div(size).toVar()
    const leans = length(up.xz).toVar()
    const stiff = smoothstep(0.14, 0.4, leans)
    positionLocal.subAssign(back(vec3(up.x, 0, up.z)).mul(root.y.mul(smoothstep(1, 13, root.y).oneMinus()).mul(stiff.oneMinus())))
    if (!leaf) return
    const shiver = gust
      .mul(0.22)
      .add(0.05)
      .mul(wind)
      .add(min(0.5, leans.mul(6)))
    const beat = sin(time.mul(leaf.z.mul(5).add(4)).add(leaf.z.mul(6.2832)).add(root.x))
    positionLocal.addAssign(normalLocal.mul(leaf.y.mul(near).mul(shiver).mul(beat)))
  }

  override setupDiffuseColor(builder: NodeBuilder): void {
    const tree = this.tree!
    const leaves = tree.cards ? this.leafColour() : this.crownColour(tree)
    this.colorNode = leaves as unknown as typeof this.colorNode
    super.setupDiffuseColor(builder)
    this.colorNode = null
  }

  /** `CARD_COLOR`: a single leaf brings its colour with it. */
  private leafColour(): V3 {
    const up = leafAt.y
    const fine = smoothstep(0.05, 0.16, length(vec2(dFdx(up), dFdy(up)))).oneMinus()
    const veins = leafVeins(abs(leafAt.x), up)
    this.seen = { leaf: float(1), thin: look.w, fine, bark: vec4(0), dx: vec3(0), dy: vec3(0) }
    return look.xyz.mul(mix(0.7, 1.08, smoothstep(0, 0.55, up))).mul(veins.mul(fine).mul(0.3).add(1))
  }

  /** `TREE_CUT` and `TREE_COLOR`: the crown and the bark. */
  private crownColour(tree: TreeRecipe): V3 {
    const { own: said } = tree
    const { style, noise } = this.uniforms!
    const leaf = crown.x.toVar()
    const fill = floatOf(said.uLeafFill)
    If(fill.lessThan(1).and(leaf.greaterThan(0.5)), () => void Discard(leafClump(at).greaterThan(leafKeep(fill))))
    const [dx, dy] = [dFdx(at).toVar(), dFdy(at).toVar()]
    const fine = fineness(length(dx), length(dy), 0.05, 0.22).toVar()
    const bark = vec4(0.5, 0, 0, 0).toVar()
    const thin = float(0.5).toVar()
    const plain = plainColour()
    const own = (tree.map ? pictureOf(tree.map).sample(uv()).rgb.mul(plain) : plain).toVar()
    // (read out here: how coarse a level is asked for goes by the pixels beside, and those may take the other way)
    const soft = (tree.map ? pictureOf(tree.map).sample(uv()).bias(3).rgb.mul(plain) : plain).toVar()
    const leaves = own.toVar()
    If(leaf.greaterThan(0), () => {
      const seen = leafLook(said, soft, noise3(noise.uNoise, at.mul(0.55).toVar()), about.z, crown.zw).toVar()
      thin.assign(seen.w)
      leaves.assign(seen.xyz.mul(about.y.mul(leaf).mul(0.38).oneMinus()))
    })
    If(leaf.lessThan(1), () => {
      If(crown.z.greaterThan(0.9).and(leaf.lessThanEqual(0)), () => {
        if (!tree.map) return
        // sawn through: fresh wood with its rings
        const ring = sin(
          length(uv())
            .mul(13)
            .add(leafNoise(at.mul(1.3)).x.mul(4)),
        )
          .mul(0.5)
          .add(0.5)
        own.assign(mix(vec3(0.32, 0.17, 0.075), vec3(0.6, 0.39, 0.2), ring.mul(0.65).add(0.35)))
      }).Else(() => {
        const pale = smoothstep(0.12, 0.4, dot(own, LUMA)).toVar()
        If(fine.greaterThan(0), () => {
          bark.assign(barkRelief(at).mul(vec4(1, vec3(fine.mul(pale.mul(0.7).oneMinus())))))
          own.mulAssign(mix(1, mix(0.6, 1.28, smoothstep(0.1, 0.85, bark.x)), fine.mul(pale.mul(0.75).oneMinus())))
        })
        own.mulAssign(mix(vec3(0.5, 0.46, 0.4), vec3(1), smoothstep(-0.2, 1.8, at.y.add(bark.x.mul(0.8)))))
        const low = smoothstep(0.5, 9.5, at.y).oneMinus().toVar()
        const moss = floatOf(style.uTrunkMoss)
        If(moss.mul(low).greaterThan(0), () => void own.assign(mossed(own, at, bark.x, about.x, moss, low)))
      })
    })
    this.seen = { leaf, thin, fine, bark, dx, dy }
    return mix(own, leaves, leaf)
  }

  /** (a leaf at the rim of the snow is dusted at its tip; on the bark, snow lies on what looks up, as on any thing) */
  override snowOn(): SnowOn {
    if (this.tree!.cards) return { liesOn: normalViewGeometry, facesUp: () => crown.y.mul(2).sub(1.06).add(leafAt.y.mul(0.2)) }
    return { liesOn: normalViewGeometry.mul(faceDirection), facesUp: (lies) => mix(lies.y.sub(0.35), crown.y.mul(2).sub(1), crown.x) }
  }

  override setupNormal(): Node<'vec3'> {
    const tree = this.tree!
    const { leaf, fine, bark, dx, dy } = this.seen!
    if (tree.cards) {
      // lit the way it was turned when it grew, whichever side is seen; folded along the rib
      const across = leafAt.x
      const fold = vec2(dFdx(across), dFdy(across)).mul(across.sign())
      return treeBump(positionView, normalViewGeometry, fold.mul(about.y).mul(0.03))
    }
    // (not `normalView`: that is what is being worked out here)
    const smooth = normalViewGeometry.mul(faceDirection).toVar()
    const relief = tree.normalMap ? pressed(pictureOf(tree.normalMap).sample(uv()).xyz.mul(2).sub(1), smooth) : smooth
    const n = mix(relief, smooth, leaf.mul(0.65)).normalize().toVar()
    If(fine.greaterThan(0).and(leaf.lessThan(1)), () => {
      const up = abs(n.transformNormalByInverseViewMatrix(cameraViewMatrix).y)
      const rise = vec2(dot(bark.yzw, dx), dot(bark.yzw, dy))
      n.assign(treeBump(positionView, n, rise.mul(smoothstep(0.55, 0.85, up).oneMinus().mul(leaf.oneMinus()).mul(0.03))))
    })
    return n
  }

  override setupLightingModel(): PhongLightingModel {
    return new LeafLight(this.tree!, this.seen!, this.taken(this.uniforms!)) as unknown as PhongLightingModel
  }

  override setupLighting(builder: NodeBuilder): Node {
    const lit = super.setupLighting(builder) as Node<'vec3'>
    if (!this.holes) return lit
    const done = lit.toVar()
    // (after the light: what goes still takes part in the slopes of the pixels beside it)
    const pixel = floor(pixelAt()).toVar()
    const size = floatOf(fadeNoise.uFadeNoiseSize)
    const when = fract(fract(pixel.dot(vec2(0.06711056, 0.00583715))).mul(52.9829189)).toVar()
    If(
      size.greaterThan(0),
      () =>
        void when.assign(
          pictureOf(fadeNoise.uFadeNoise)
            .sample(pixel.add(0.5).div(size))
            .level(0)
            .x.mul(255 / 256),
        ),
    )
    const gone = varying(instanceNumbers.xy).setInterpolation('flat') as unknown as V2
    if (this.holes === 'fade')
      Discard(mix(when.lessThan(gone.x).select(1, 0), when.lessThan(gone.x).select(0, 1), gone.y.greaterThan(0.5).select(1, 0)).greaterThan(0.5))
    else Discard(when.lessThan(gone.x.mul(this.open(cameraProjectionMatrix.mul(vec4(positionView, 1)) as unknown as V4))))
    return done
  }
}

/** The trees of the island drawn with nodes, in place of what `leafMaterial` made. */
export const treeNodes = (uniforms: SceneUniforms): TreeLooks => ({
  of(base: Material): Material | undefined {
    const tree = treeOf(base)
    if (!tree) return undefined
    const material = new TreeMaterial({ color: tree.color, side: base.side, vertexColors: base.vertexColors, userData: base.userData })
    material.tree = tree
    return stylizeNodes(uniforms, material, { roughShade: tree.rough, weather: true })
  },
  open(material: Material, window: boolean): Material | undefined {
    if (!(material instanceof TreeMaterial)) return undefined
    return Object.assign(material.clone(), { holes: window ? 'window' : 'fade' })
  },
})
