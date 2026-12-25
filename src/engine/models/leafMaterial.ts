import { BufferAttribute, BufferGeometry, Color, MeshDepthMaterial, Vector2, type Material, type WebGLProgramParametersWithUniforms } from 'three'
import type { SceneUniforms } from '../render/SceneUniforms'
import { sightWindow } from '../render/lodTransition'
import { stylize } from '../render/style'
import type { ModelDef } from './defs'
import { growCards, type CardRules } from './leafCards'
import { plainMaterial, type Drawn } from './plainMaterial'
import { CARD_NORMAL, TREE_COLOR, TREE_CUT, TREE_FRAGMENT_DECLS, TREE_NORMAL, TREE_THROUGH, TREE_VERTEX, TREE_VERTEX_DECLS } from './leafShader'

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
    CARDS.set(drawn, { material: cards, rules: spec.leaves })
    drawn.addEventListener('dispose', () => cards.dispose())
  }
  return drawn
}

function leafUniforms(uniforms: SceneUniforms, model: Tree, spec: MeshSpec, colors?: LeafColors): Uniforms {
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
  }
}

function treeMaterial(uniforms: SceneUniforms, model: Tree, spec: MeshSpec, own: Uniforms, cards: boolean): Material {
  const material = plainMaterial(model, spec.bright)
  // Written into the shader and not into `material.defines`: a copy of a Lambert material (its twin out in the weather)
  // leaves those behind. (A leaf at the rim of the snow is dusted at
  // its tip; on the bark, snow lies on what looks up, as on any thing.)
  const defines = cards
    ? '#define LEAF_CARDS\n#define SNOW_FACES_UP (vCrown.y * 2.0 - 1.06 + 0.2 * vLeafUv.y)\n'
    : '#define SNOW_FACES_UP mix(thingUp.y - 0.35, vCrown.y * 2.0 - 1.0, vCrown.x)\n'
  if (cards) material.normalMap = null
  material.onBeforeCompile = (shader) => {
    withTreeVertex(shader, own, defines)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + defines + TREE_FRAGMENT_DECLS)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + TREE_CUT + TREE_COLOR)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + TREE_NORMAL)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + TREE_THROUGH)
    if (!cards) return
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', CARD_NORMAL)
    // (an instance's colour is no colour here: how far its crown is open, and how many of its leaves are out)
    shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', '#ifdef USE_INSTANCING_COLOR\nvColor = vec4(1.0);\n#endif')
  }
  material.customProgramCacheKey = () => (cards ? 'leaf-cards' : 'leaf')
  return stylize(uniforms, material)
}

function withTreeVertex(shader: WebGLProgramParametersWithUniforms, own: Uniforms, defines: string): void {
  Object.assign(shader.uniforms, own)
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\n' + defines + TREE_VERTEX_DECLS)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + TREE_VERTEX)
}

const LEAF_SHADOWS = new WeakMap<Material, Material>()

/** What a thinned crown drawn with `material` casts its shadow with (the same clumps gone); none for a full one. */
export const leafShadow = (material: Material): Material | undefined => LEAF_SHADOWS.get(material)

/** The single leaves of a crown, drawn over it close up with a material of their own. */
const CARDS = new WeakMap<Material, { material: Material; rules: CardRules }>()
/** Grown once for each crown, freed with it. */
const GROWN = new WeakMap<BufferGeometry, BufferGeometry>()

/** The leaves that stand out of the crown `geo` drawn with `material`, if it has any. */
export function leafCards(material: Material, geo: BufferGeometry): { geometry: BufferGeometry; material: Material } | undefined {
  const cards = CARDS.get(material)
  if (!cards || !geo.index || !geo.hasAttribute('crown') || !geo.hasAttribute('uv')) return undefined
  let geometry = GROWN.get(geo)
  if (!geometry) {
    const of = (name: string) => geo.getAttribute(name).array
    const data = growCards({ position: of('position'), normal: of('normal'), uv: of('uv'), crown: of('crown'), index: geo.index.array }, cards.rules)
    geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(data.position, 3))
    geometry.setAttribute('normal', new BufferAttribute(data.normal, 3))
    geometry.setAttribute('uv', new BufferAttribute(data.uv, 2))
    geometry.setAttribute('crown', new BufferAttribute(data.crown, 4, true))
    geometry.setAttribute('leafRoot', new BufferAttribute(data.root, 3))
    geometry.setAttribute('leafUv', new BufferAttribute(data.leaf, 4, true))
    geometry.setIndex(new BufferAttribute(data.index, 1))
    const grown = geometry
    geo.addEventListener('dispose', () => {
      GROWN.delete(geo)
      grown.dispose()
    })
    GROWN.set(geo, geometry)
  }
  return { geometry, material: cards.material }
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
