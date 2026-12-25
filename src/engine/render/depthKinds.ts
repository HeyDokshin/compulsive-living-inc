/**
 * Depth materials for the shadow maps, one a kind of mesh. three draws every caster with one of its own, and works out
 * its program anew each time a skinned, an instanced and a plain mesh follow one another: a dozen times a frame, some
 * kilobytes of garbage each. Never freed: the whole page shares them.
 */
import { DataTexture, DoubleSide, Mesh, MeshDepthMaterial, PlaneGeometry, WebGLRenderTarget, type Camera, type Scene, type WebGLRenderer } from 'three'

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

let wing: Mesh | null = null
/**
 * Make beforehand what a thin painted thing casts with (an insect's wing: seen from both sides, cut out by its
 * picture): three does it at the first such shadow, and the first butterfly would stop the picture for a moment.
 */
export function readyWingShadow(renderer: WebGLRenderer, scene: Scene, camera: Camera): void {
  wing ??= new Mesh(new PlaneGeometry(0, 0), new MeshDepthMaterial({ side: DoubleSide, map: new DataTexture(new Uint8Array(4), 1, 1), alphaTest: 0.5 }))
  // (as in a shadow map: into a target of its own, whatever the picture itself goes to)
  const target = renderer.getRenderTarget()
  const map = new WebGLRenderTarget(1, 1)
  renderer.setRenderTarget(map)
  renderer.compile(wing, camera, scene)
  renderer.setRenderTarget(target)
  map.dispose()
}
