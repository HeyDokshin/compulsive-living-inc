/** An insect (see insect.ts) as three.js draws it: its geometry, and a mesh of its own bones for one that moves. */
import { Bone, BufferGeometry, Float32BufferAttribute, Matrix4, Skeleton, SkinnedMesh, Uint8BufferAttribute, type Material, type Mesh } from 'three'
import { castAs } from '../render/depthKinds'
import type { ModelDef } from './defs'
import { buildInsect, insectBones, type InsectDef } from './insect'
import { setGlow, toGeometry } from './modelGeometry'
import type { VoxelModel } from './voxelModel'

/** How far its limbs may reach past where they are built (× its size): it is kept in the picture by that. */
const REACH = 1.25

/** What stands for its voxels: how big it is, and its colours. */
export const insectModel = (def: InsectDef, palette: Record<string, string>): VoxelModel => ({
  size: [...def.size],
  voxels: new Uint8Array(0),
  colors: ['#000000', ...Object.values(palette)],
})

/** Standing on its middle, whatever the pivot: an insect's origin is the ground under it. */
export function insectGeometry(insect: InsectDef, def: ModelDef, colors: string[]): BufferGeometry {
  const data = buildInsect(insect, Object.keys(def.palette))
  const geo = toGeometry(data, colors)
  const color = geo.getAttribute('color')
  data.tone.forEach((k, i) => color.setXYZ(i, color.getX(i) * k, color.getY(i) * k, color.getZ(i) * k))
  setGlow(geo, data.colorIndex, def)
  geo.boundingSphere!.radius *= REACH
  // (what follows which bone is kept beside it: standing still it is merged with other glossy things, which have none)
  const walks = new BufferGeometry()
  walks.userData.shared = true
  walks.boundingSphere = geo.boundingSphere!.clone()
  walks.setAttribute('skinIndex', new Uint8BufferAttribute(data.skinIndex, 4))
  walks.setAttribute('skinWeight', new Float32BufferAttribute(data.skinWeight, 4))
  for (const name of Object.keys(geo.attributes)) walks.setAttribute(name, geo.getAttribute(name))
  walks.setIndex(geo.index)
  geo.userData.walks = walks
  geo.addEventListener('dispose', () => walks.dispose())
  return geo
}

/** The same insect on bones of its own, named as `insectBones` says: turn and move them. `skeleton.dispose()` frees it. */
export function insectOnBones(still: Mesh, insect: InsectDef, material: Material): SkinnedMesh {
  const mesh = new SkinnedMesh(still.geometry.userData.walks as BufferGeometry, material)
  const bones = insectBones(insect).map(({ name, at }) => {
    const bone = new Bone()
    bone.name = name
    bone.position.set(...at)
    return bone
  })
  // (side by side, none on another: where each stands is told in the insect's own space)
  for (const b of bones) mesh.add(b)
  mesh.bind(
    new Skeleton(
      bones,
      bones.map((b) => new Matrix4().makeTranslation(-b.position.x, -b.position.y, -b.position.z)),
    ),
    new Matrix4(),
  )
  mesh.receiveShadow = true
  castAs(mesh, 'skinned')
  mesh.boundingSphere = still.geometry.boundingSphere!.clone()
  return mesh
}
