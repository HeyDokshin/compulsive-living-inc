/** What makes the view of a `model`: a thing, a character, parts on hinges, or a plain box. */
import { BoxGeometry, Mesh, MeshLambertMaterial, type Object3D } from 'three'
import { FinishMaterials } from '../models/finishMaterial'
import type { ModelLibrary } from '../models/ModelLibrary'
import { lookOf } from '../models/SkinnedLibrary'
import type { ModelSpec } from '../types'
import type { SceneUniforms } from './SceneUniforms'
import { stylize } from './style'

export class EntityViews {
  private readonly boxGeometries = new Map<string, BoxGeometry>()
  private readonly boxFinishes = new FinishMaterials()
  private readonly boxMaterials = new Map<string, MeshLambertMaterial>()

  constructor(
    private readonly uniforms: SceneUniforms,
    private readonly library: ModelLibrary,
  ) {}

  /** `turned`: parts that move about their hinges; `passing`: a character nobody looks at closely (`SkinnedLook`). */
  make(spec: ModelSpec, turned?: readonly string[], passing = false): Object3D {
    if (spec.shape === 'voxel' && spec.ref) return this.library.createVoxel(spec.ref, { ...spec, weather: true, turned })
    // (till its file is there, or for good if there is none, a character is an empty view over its soft shadow)
    if (spec.shape === 'skinned') {
      return this.library.skinned.create(spec.ref ?? '', {
        ...lookOf(spec),
        passing,
        part: (slot) => {
          const id = spec.wear?.[slot]
          if (id) return this.library.createVoxel(id, { scale: 1, palette: spec.palette, finish: spec.clothing?.[slot] })
        },
      })
    }
    if (spec.shape === 'rig' && spec.ref) return this.library.createRig(spec.ref, spec)
    const [w, h, d] = spec.size
    const gKey = `${w}x${h}x${d}:${spec.anchor}`
    let geo = this.boxGeometries.get(gKey)
    if (!geo) {
      geo = new BoxGeometry(w, h, d)
      geo.userData.shared = true
      if (spec.anchor === 'bottom') geo.translate(0, h / 2, 0)
      this.boxGeometries.set(gKey, geo)
    }
    let mat = this.boxMaterials.get(spec.color)
    if (!mat) this.boxMaterials.set(spec.color, (mat = stylize(this.uniforms, new MeshLambertMaterial({ color: spec.color }), { weather: true })))
    const mesh = new Mesh(geo, this.boxFinishes.get(mat, spec.finish))
    mesh.castShadow = mesh.receiveShadow = true
    return mesh
  }

  dispose(): void {
    for (const g of this.boxGeometries.values()) g.dispose()
    this.boxGeometries.clear()
    for (const m of this.boxMaterials.values()) m.dispose()
    this.boxMaterials.clear()
    this.boxFinishes.clear()
  }
}
