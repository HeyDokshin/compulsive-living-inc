import {
  BufferAttribute,
  BufferGeometry,
  Color,
  MeshDepthMaterial,
  Vector2,
  type Material,
  type MeshLambertMaterial,
  type Texture,
  type WebGLProgramParametersWithUniforms,
} from 'three'
import type { SceneUniforms } from '../render/SceneUniforms'
import { sightWindow } from '../render/lodTransition'
import { stylize } from '../render/style'
import type { ModelDef } from './defs'
import type { CardData } from './leafCards'
import { plainMaterial, type Drawn } from './plainMaterial'
import { CARD_COLOR, CARD_NORMAL, TREE_COLOR, TREE_CUT, TREE_FRAGMENT_DECLS, TREE_NORMAL, TREE_THROUGH, TREE_VERTEX, TREE_VERTEX_DECLS } from './leafShader'

/** What the season does to a tree's leaves. */
export interface LeafColors {
  /** The colour they lean to, and how much (0: their own). */
  l: string
  tint: number
  /** The older, deeper leaves among them and the young light ones (none: a shade off `l`). */
  d?: string
  h?: string
  /** How full the crown is (0…1): bare boughs in winter, all leaves in summer. Clumps go first, not single leaves. */
  fill: number
}

/** A tree as it was read: with the colour its leaves have in the picture (linear). */
type Tree = Drawn & { leafColor?: [number, number, number] }
type MeshSpec = NonNullable<ModelDef['mesh']>
type Uniforms = Record<string, { value: unknown }>

/**
 * A tree: its picture with the leaves turned towards other colours (the seasons), keeping their own light and dark,
 * and the bark in relief. What is a leaf is told by the crown worked out from the shape (`crown.ts`), not by the hue
 * of each pixel. Without `colors` it is all bark (a stump, a dead tree).
 */
export function leafMaterial(uniforms: SceneUniforms, model: Tree, spec: MeshSpec, colors?: LeafColors): Material {
  const own = leafUniforms(uniforms, model, spec, colors)
  const drawn = treeMaterial(uniforms, model, spec, own, false)
  if (!colors) return drawn
  if (colors.fill < 1) {
    const shadow = leafDepth(own)
    LEAF_SHADOWS.set(drawn, shadow)
    drawn.addEventListener('dispose', () => shadow.dispose())
  }
  if (spec.leaves) {
    const cards = treeMaterial(uniforms, model, spec, own, true)
    CARDS.set(drawn, cards)
    drawn.addEventListener('dispose', () => cards.dispose())
  }
  return drawn
}

function leafUniforms(uniforms: SceneUniforms, model: Tree, spec: MeshSpec, colors?: LeafColors) {
  const l = new Color(colors?.l ?? '#ffffff')
  const [r, g, b] = model.leafColor ?? [spec.leaf ?? 1, spec.leaf ?? 1, spec.leaf ?? 1]
  return {
    uLeaf: { value: l },
    uLeafDeep: { value: colors?.d ? new Color(colors.d) : l.clone().multiplyScalar(0.7) },
    uLeafHigh: { value: colors?.h ? new Color(colors.h) : l.clone().multiplyScalar(1.25) },
    uLeafOwn: { value: new Color(r, g, b).multiplyScalar(spec.bright) },
    uLeafTone: { value: new Vector2((spec.leaf ?? 1) * spec.bright, colors?.tint ?? 0) },
    uLeafFill: { value: colors?.fill ?? 1 },
    uLeafThickness: { value: spec.leafThickness ?? 1 },
    uLeafCards: uniforms.style.uLeafCards,
    uSight: sightWindow,
    uNoon: uniforms.style.uNoon,
    uTrunkMoss: uniforms.style.uTrunkMoss,
    uNoise: uniforms.noise.uNoise,
  }
}

function treeMaterial(uniforms: SceneUniforms, model: Tree, spec: MeshSpec, own: TreeRecipe['own'], cards: boolean): Material {
  const material = plainMaterial(model, spec.bright)
  // Written into the shader and not into `material.defines`: a copy of a Lambert material (its twin out in the weather)
  // leaves those behind. (A leaf at the rim of the snow is dusted at
  // its tip; on the bark, snow lies on what looks up, as on any thing.)
  const defines = cards
    ? '#define LEAF_CARDS\n#define SNOW_FACES_UP (vCrown.y * 2.0 - 1.06 + 0.2 * vLeafUv.y)\n'
    : '#define SNOW_FACES_UP mix(lies.y - 0.35, vCrown.y * 2.0 - 1.0, vCrown.x)\n'
  if (cards) material.normalMap = null
  material.onBeforeCompile = (shader) => {
    withTreeVertex(shader, own, defines)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + defines + TREE_FRAGMENT_DECLS)
      .replace('#include <map_fragment>', cards ? CARD_COLOR : '#include <map_fragment>\n' + TREE_CUT + TREE_COLOR)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + TREE_NORMAL)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + TREE_THROUGH)
    if (!cards) return
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', CARD_NORMAL)
    // (an instance's colour is no colour here: how far its crown is open, and how many of its leaves are out)
    shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', '#ifdef USE_INSTANCING_COLOR\nvColor = vec4(1.0);\n#endif')
  }
  material.customProgramCacheKey = () => (cards ? 'leaf-cards' : 'leaf')
  TREES.set(material, {
    cards,
    own,
    rough: !!spec.leaf,
    color: material.color,
    map: material.map && { value: material.map },
    normalMap: material.normalMap && { value: material.normalMap },
  })
  return stylize(uniforms, material, { roughShade: !!spec.leaf })
}

/** What a tree's material is made from, for who draws the same with nodes (leafNodes.ts). */
export interface TreeRecipe {
  /** The single leaves, not the crown. */
  cards: boolean
  own: ReturnType<typeof leafUniforms>
  rough: boolean
  color: MeshLambertMaterial['color']
  map: { value: Texture } | null
  normalMap: { value: Texture } | null
}
const TREES = new WeakMap<Material, TreeRecipe>()
export const treeOf = (material: Material): TreeRecipe | undefined => TREES.get(material)

function withTreeVertex(shader: WebGLProgramParametersWithUniforms, own: Uniforms, defines: string): void {
  Object.assign(shader.uniforms, own)
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\n' + defines + TREE_VERTEX_DECLS)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + TREE_VERTEX)
}

const LEAF_SHADOWS = new WeakMap<Material, Material>()

/** What a thinned crown drawn with `material` casts its shadow with (the same clumps gone); none for a full one. */
export const leafShadow = (material: Material): Material | undefined => LEAF_SHADOWS.get(material)

/** What the single leaves of a crown are drawn with, over it, close up. */
const CARDS = new WeakMap<Material, Material>()
/** Made once for each crown, freed with it. */
const GROWN = new WeakMap<BufferGeometry, BufferGeometry>()

/** The leaves grown on a tree as it was read, and where its first point was then: it is drawn from copies moved to their pivot. */
interface Leaves {
  data: CardData
  at: [number, number, number]
  taken: boolean
}

const firstPoint = (geo: BufferGeometry): [number, number, number] => {
  const p = geo.getAttribute('position')
  return [p.getX(0), p.getY(0), p.getZ(0)]
}

/** Keep the leaves grown on a crown with it (and with its copies). */
export function keepLeaves(geo: BufferGeometry, data: CardData): void {
  geo.userData.leaves = { data, at: firstPoint(geo), taken: false } satisfies Leaves
}

/** The leaves that stand out of the crown `geo` drawn with `material`, if it has any. */
export function leafCards(material: Material, geo: BufferGeometry): { geometry: BufferGeometry; material: Material } | undefined {
  const cards = CARDS.get(material)
  const leaves = geo.userData.leaves as Leaves | undefined
  if (!cards || !leaves) return undefined
  let geometry = GROWN.get(geo)
  if (!geometry) {
    const { data, at } = leaves
    const now = firstPoint(geo)
    const moved = (from: Float32Array<ArrayBuffer>) => {
      const to = leaves.taken ? from.slice() : from // (nearly always there is one copy: no second set of them then)
      for (let i = 0; i < to.length; i++) to[i]! += now[i % 3]! - at[i % 3]!
      return new BufferAttribute(to, 3)
    }
    geometry = new BufferGeometry()
    geometry.setAttribute('position', moved(data.position))
    geometry.setAttribute('normal', new BufferAttribute(data.normal, 3))
    geometry.setAttribute('uv', new BufferAttribute(data.uv, 2))
    geometry.setAttribute('crown', new BufferAttribute(data.crown, 4, true))
    geometry.setAttribute('leafRoot', moved(data.root))
    geometry.setAttribute('leafUv', new BufferAttribute(data.leaf, 4, true))
    geometry.setIndex(new BufferAttribute(data.index, 1))
    if (!leaves.taken) leaves.at = now
    leaves.taken = true
    const grown = geometry
    geo.addEventListener('dispose', () => {
      GROWN.delete(geo)
      grown.dispose()
    })
    GROWN.set(geo, geometry)
  }
  return { geometry, material: cards }
}

/** The shadow pass of a thinned crown: the plain depth, but for the clumps the crown has lost (TREE_CUT). */
function leafDepth(own: Uniforms): Material {
  const depth = new MeshDepthMaterial()
  depth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, own)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 crown;\nvarying vec4 vCrown;\nvarying vec3 vLeafAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLeafAt = position;\nvCrown = crown;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + TREE_FRAGMENT_DECLS)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + TREE_CUT)
  }
  depth.customProgramCacheKey = () => 'leaf-depth'
  return depth
}
