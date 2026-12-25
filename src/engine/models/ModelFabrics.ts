import { Color, Float32BufferAttribute, type BufferGeometry } from 'three'
import type { FabricSlots, PatternUniforms } from '../render/characterMaterial'
import type { FabricTextures } from '../render/fabric'
import type { ModelDef } from './defs'
import { autoFabric, fabricIds, fabricWeights } from './modelGeometry'
import type { CharacterLook, Pattern } from './modelTypes'
import type { VoxelModel } from './voxelModel'

const CLOTH_MATERIALS = new Set(['core:linen', 'core:canvas', 'core:tweed', 'core:knit', 'core:denim', 'core:felt'])

/** The generated surfaces of models (weave, grain, stone…): which a model gets, its weights per vertex, its uniforms. */
export class ModelFabrics {
  /** Fabric detail textures (set by the game once materials exist). */
  textures: FabricTextures | null = null
  /** Materials picked from a model's colors (null: none). */
  private auto = new WeakMap<ModelDef, NonNullable<ModelDef['fabric']> | null>()

  constructor(private host: { look: CharacterLook }) {}

  /**
   * The model's own `fabric`, or one chosen from its colors: every model gets a generated surface
   * (see `autoFabric`).
   */
  private of(model: VoxelModel, def: ModelDef): NonNullable<ModelDef['fabric']> | undefined {
    if (def.fabric) return def.fabric
    // heads with drawn faces keep clean skin
    if (!this.host.look.fabric || !def.layers || def.face) return undefined
    let f = this.auto.get(def)
    if (f === undefined) this.auto.set(def, (f = autoFabric(model, def)))
    return f ?? undefined
  }

  /** Part of the key of what is built with `set`: a surface chosen from the colors comes and goes with the graphics level. */
  key(def: ModelDef): string {
    return !def.fabric && this.host.look.fabric ? '|auto' : ''
  }

  /** Fabric slot weights per vertex (one-hot from the painted character; blends between). */
  set(geo: BufferGeometry, colorIndex: ArrayLike<number>, model: VoxelModel, def: ModelDef): void {
    const f = this.of(model, def)
    // (`fabric` with no keys: clean by its own wish, whatever its colours suggest)
    if (!f || !Object.keys(f.keys).length) return
    const weights = fabricWeights(colorIndex, def.palette, f)
    const surface = geo.getAttribute('hardSurface')
    // (it already has one for every colour)
    if (surface && !def.fabric) return
    if (surface) {
      for (let i = 0; i < colorIndex.length; i++) if (surface.getX(i)) weights.fill(0, i * 3, i * 3 + 3)
      if (!weights.some((weight) => weight > 0)) return
    }
    geo.setAttribute('fabric', new Float32BufferAttribute(weights, 3))
    geo.userData.fabric = f
  }

  /** Uniforms of a part's fabric materials (null: no fabric, or the look turned it off). */
  slots(def: ModelDef, geo: BufferGeometry): FabricSlots | undefined {
    const f = (geo.userData.fabric as ModelDef['fabric']) ?? def.fabric
    if (!f || !this.textures || !this.host.look.fabric || !geo.getAttribute('fabric')) return undefined
    const ids = fabricIds(f)
    const tex = (i: number) => this.textures!.uniform(ids[i] ?? ids[0]!)
    const grain = f.grain ?? 'y'
    return {
      uMat0: tex(0),
      uMat1: tex(1),
      uMat2: tex(2),
      uMatScale: { value: 1 / f.tile },
      uMatStrength: { value: f.strength },
      uMatAlways: { value: f.always ? 1 : 0 },
      uClothSlots: { value: [0, 1, 2].map((i) => Number(CLOTH_MATERIALS.has(ids[i] ?? ''))) as [number, number, number] },
      uClothGrain: { value: [Number(grain === 'x'), Number(grain === 'y'), Number(grain === 'z')] },
      uClothFolds: { value: f.folds ?? 0 },
    }
  }

  pattern(p: Pattern): PatternUniforms {
    const c = new Color(p.color)
    return { uPat: this.textures!.mask(p.material), uPatColor: { value: [c.r, c.g, c.b] }, uPatScale: { value: 1 / p.tile } }
  }
}
