/** What models are drawn with: one material for every look, whichever models share it. */
import { MeshLambertMaterial, type BufferGeometry, type Material, type Texture } from 'three'
import { createCharacterMaterial } from '../render/characterMaterial'
import { withGlow } from '../render/glow'
import { withHardSurface } from '../render/hardSurface'
import { opticalMaterial } from '../render/opticalFinish'
import type { SceneUniforms } from '../render/SceneUniforms'
import { stylize } from '../render/style'
import { disposeWeathered } from '../render/surfaceWeather'
import type { ModelDef } from './defs'
import { withFaces, type FaceAtlas } from './FaceAtlas'
import { FinishMaterials } from './finishMaterial'
import { leafMaterial } from './leafMaterial'
import type { MadeFinish } from './made'
import type { MeshModel } from './MeshLibrary'
import type { ModelFabrics } from './ModelFabrics'
import { leafColors, leafKey } from './modelGeometry'
import type { CharacterLook, Pattern } from './modelTypes'
import { paintKey, paintMaterial } from './paintMaterial'
import { createPlantMaterial } from './plantMaterial'
import { wingMaterial } from './wing'

/** Some of its colours alone take a dye or a pattern (attribute `dyed`, `vDyed` in the shader). */
function withDyed(material: Material): void {
  const prepare = material.onBeforeCompile.bind(material)
  const key = material.customProgramCacheKey.bind(material)
  material.userData.dyed = true
  material.onBeforeCompile = (shader, renderer) => {
    prepare(shader, renderer)
    shader.vertexShader =
      'attribute float dyed; varying float vDyed;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvDyed = dyed;')
    shader.fragmentShader = 'varying float vDyed;\n#define PATTERN_ON step(0.5, vDyed)\n' + shader.fragmentShader
  }
  material.customProgramCacheKey = () => `${key()}|dyed`
}

export class ModelMaterials {
  private readonly crisp: Material
  readonly plain: Material
  /** The same, for models with parts that light up at dusk (`glow`). */
  private readonly glow: Material
  readonly finishes = new FinishMaterials()
  readonly byLook = new Map<string, Material>()

  constructor(
    private readonly uniforms: SceneUniforms,
    private readonly host: { look: CharacterLook },
    private readonly fabric: ModelFabrics,
    private readonly meshModels: ReadonlyMap<string, MeshModel>,
    private readonly atlas: FaceAtlas,
  ) {
    this.crisp = stylize(uniforms, new MeshLambertMaterial({ vertexColors: true, userData: { microBevel: true, shared: true } }))
    // (lent to every model: `shared`, so a plugin's object being released leaves them)
    this.plain = stylize(uniforms, new MeshLambertMaterial({ vertexColors: true, userData: { shared: true } }))
    this.glow = withGlow(uniforms, stylize(uniforms, new MeshLambertMaterial({ vertexColors: true, userData: { shared: true } })))
  }

  private own(key: string, make: () => Material): Material {
    let m = this.byLook.get(key)
    if (!m) this.byLook.set(key, (m = make()))
    return m
  }

  /** A group of a made thing's pieces: things of one finish share one material, whatever they are. */
  made(geo: BufferGeometry, group: MadeFinish, pattern?: Pattern): Material {
    const glows = geo.hasAttribute('glow')
    const lit = (m: Material) => (glows ? withGlow(this.uniforms, m) : m)
    if (group !== 'hard')
      return this.own(`made|${group}${glows ? '|glow' : ''}`, () => {
        // (its scratches run along x of its pieces: along a bar, round what is turned)
        const finish =
          group === 'metal' ? ({ kind: group, axis: 'x' } as const) : group === 'glass' ? ({ kind: group, thickness: 0.18 } as const) : { kind: group }
        return lit(opticalMaterial(this.uniforms, finish))
      })
    const hard = geo.hasAttribute('hardSurface')
    const faces = geo.hasAttribute('face')
    const dyed = geo.hasAttribute('dyed')
    const pat = pattern && this.fabric.textures ? this.fabric.pattern(pattern) : undefined
    if (!hard && !faces && !pat && !dyed) return glows ? this.glow : this.plain
    return this.own(`made|${hard}|${faces}|${glows}|${dyed}${pat ? JSON.stringify(pattern) : ''}`, () => {
      const m = pat
        ? createCharacterMaterial(this.uniforms, undefined, undefined, pat)
        : stylize(this.uniforms, new MeshLambertMaterial({ vertexColors: true }))
      m.userData.shared = true
      if (dyed) withDyed(m)
      if (hard) withHardSurface(this.uniforms, m, 'made')
      if (faces) withFaces(this.atlas, m)
      return lit(m)
    })
  }

  /** What insects on bones are drawn with, one for all of them (drawn still, they share the glossy things'). */
  insect(): Material {
    return this.own('insect', () => createCharacterMaterial(this.uniforms))
  }

  /** Plain voxel color, or the weave / leaves of the model's `fabric` (shown at every distance unless it is clothing). */
  of(id: string, def: ModelDef, geo: BufferGeometry, pattern?: Pattern, palette?: Record<string, string>): Material {
    const pat = pattern && this.fabric.textures ? this.fabric.pattern(pattern) : undefined
    if (def.mesh) {
      const own = this.meshModels.get(id)
      if (own && def.mesh.paint) return this.own(id + paintKey(def, palette, pat && pattern), () => paintMaterial(this.uniforms, own, def, palette, pat))
      const look = leafKey(def, palette)
      if (!own || !look) return own?.material ?? this.plain
      return this.own(id + look, () => leafMaterial(this.uniforms, own, def.mesh!, leafColors(palette!)))
    }
    if (def.plant?.still === false && this.host.look.round) return this.own('plant', () => createPlantMaterial(this.uniforms))
    if (geo.userData.wing) return wingMaterial(this.uniforms, geo, this.byLook)
    if (def.opticalFinish) {
      const finish = def.opticalFinish
      return this.own(id + '|optical', () => {
        const material = opticalMaterial(this.uniforms, finish)
        return geo.hasAttribute('glow') ? withGlow(this.uniforms, material) : material
      })
    }
    const hard = geo.hasAttribute('hardSurface')
    if (!hard && geo.hasAttribute('rimDistance') && !pattern) return this.crisp
    const fabric = this.fabric.slots(def, geo)
    const map = geo.userData.map as Texture | undefined
    const glow = !!geo.getAttribute('glow')
    const gloss = !!def.gloss || !!def.sdf
    if (!hard && !fabric && !pat && !map && !gloss) return glow ? this.glow : this.plain
    // a flat thing's picture is its own (each palette has one): its material too
    // (what is made of hard surfaces alone tells them by its corners: one material for every such thing)
    const own = !hard || fabric || pat || map
    const soft = hard && geo.hasAttribute('seam')
    const key = `${own ? id : ''}${hard ? '|hard' : ''}${soft ? ':soft' : ''}${map ? `|${geo.uuid}` : ''}${pat ? `|${JSON.stringify(pattern)}` : ''}${glow ? '|glow' : ''}${gloss ? '|gloss' : ''}${fabric ? '|fabric' : ''}`
    return this.own(key, () => {
      const mat =
        fabric || pat || map || gloss
          ? createCharacterMaterial(this.uniforms, undefined, fabric, pat)
          : stylize(this.uniforms, new MeshLambertMaterial({ vertexColors: true }))
      if (hard) {
        mat.userData.microBevel = !soft
        withHardSurface(this.uniforms, mat, soft ? 'soft' : 'blocks')
      }
      if (glow) withGlow(this.uniforms, mat)
      if (map) {
        mat.map = map
        mat.alphaTest = 0.5
      }
      return mat
    })
  }

  clear(): void {
    for (const m of this.byLook.values()) {
      disposeWeathered(m)
      m.dispose()
    }
    this.byLook.clear()
    this.finishes.clear()
  }

  dispose(): void {
    this.clear()
    for (const m of [this.crisp, this.plain, this.glow]) {
      disposeWeathered(m)
      m.dispose()
    }
  }
}
