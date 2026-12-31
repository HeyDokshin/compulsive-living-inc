/**
 * Depth materials for the shadow maps, one a kind of mesh. three draws every caster with one of its own, and works out
 * its program anew each time a skinned, an instanced and a plain mesh follow one another: a dozen times a frame, some
 * kilobytes of garbage each. Never freed: the whole page shares them.
 */
import { DataTexture, DoubleSide, Mesh, MeshDepthMaterial, PlaneGeometry, WebGLRenderTarget, type Camera, type Scene, type WebGLRenderer } from 'three'

const instanced = new MeshDepthMaterial()
const tinted = new MeshDepthMaterial()
const skinned = new MeshDepthMaterial()
/**
 * The land's own. A cliff with the sun behind it casts by its face, and what lies closer behind that than the shadow's
 * bias (`SceneLighting`: 0.14 of a block along the light) stays lit: a bright strip along the foot. So the steep faces cast from
 * this deep inside the hill; its edge moves by as much, within the shadow's own soft border.
 */
const INSIDE = 0.2
const land = new MeshDepthMaterial()
land.onBeforeCompile = (shader) => {
  shader.vertexShader = shader.vertexShader.replace(
    '#include <begin_vertex>',
    `#include <begin_vertex>\ntransformed -= normal * ${INSIDE.toFixed(2)} * (1.0 - smoothstep(0.35, 0.8, abs(normal.y)));`,
  )
}
land.customProgramCacheKey = () => 'land-depth'
for (const m of [instanced, tinted, skinned, land]) m.userData.shared = true
const KINDS = { instanced, tinted, skinned, land }

/**
 * Give a caster the depth material of its kind: placed by matrices, those with an instance colour, bent by bones, the land.
 * What its picture's alpha cuts out keeps three's own (one a material, with that picture).
 */
export function castAs(mesh: Mesh, kind: keyof typeof KINDS): void {
  if ([mesh.material].flat().some((m) => m.alphaTest > 0 || m.alphaToCoverage)) return
  mesh.customDepthMaterial = KINDS[kind]
}

/** A mesh of several materials casts its shadow in one drawing, not in one for each: the first of its groups stands for all. */
export function castWhole(mesh: Mesh): void {
  const { groups, index } = mesh.geometry
  const counts = groups.map((g) => g.count)
  mesh.onBeforeShadow = () => {
    // (three draws nothing of a group that ends before it begins)
    for (let i = 0; i < groups.length; i++) groups[i]!.count = i ? -1 : index!.count
  }
  mesh.onAfterShadow = () => {
    for (let i = 0; i < groups.length; i++) groups[i]!.count = counts[i]!
  }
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
