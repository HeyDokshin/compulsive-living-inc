/**
 * Depth materials for the shadow maps, one a kind of mesh. three draws every caster with one of its own, and works out
 * its program anew each time a skinned, an instanced and a plain mesh follow one another: a dozen times a frame, some
 * kilobytes of garbage each. Never freed: the whole page shares them.
 */
import { MeshDepthMaterial, type Mesh } from 'three'

const instanced = new MeshDepthMaterial()
const tinted = new MeshDepthMaterial()
const skinned = new MeshDepthMaterial()
for (const m of [instanced, tinted, skinned]) m.userData.shared = true

/**
 * Give a caster the depth material of its kind: placed by matrices, those with an instance colour, bent by bones.
 * What its picture's alpha cuts out keeps three's own (one a material, with that picture).
 */
export function castAs(mesh: Mesh, kind: 'instanced' | 'tinted' | 'skinned'): void {
  const mat = mesh.material
  if (Array.isArray(mat) || mat.alphaTest > 0 || mat.alphaToCoverage) return
  mesh.customDepthMaterial = kind === 'instanced' ? instanced : kind === 'tinted' ? tinted : skinned
}
