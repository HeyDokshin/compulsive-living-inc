import type { InstancedMesh, Material, Mesh, Object3D } from 'three'
import { isSkinned, type SkinnedAnim } from '../models/SkinnedLibrary'
import { disposeGhost } from './ghost'

/** Free what a view alone holds (its skeleton, its face, its fur); what it shares with others stays. */
export function disposeView(view: Object3D): void {
  disposeGhost(view)
  ;(view.userData.skinned as (SkinnedAnim & { dispose?: () => void }) | undefined)?.dispose?.()
  ;(view.userData.dispose as (() => void) | undefined)?.()
  view.traverse((o) => {
    if (o.userData.disposed) return
    const mesh = o as Mesh
    if (o.userData.fur) {
      o.userData.disposed = true
      ;(o as InstancedMesh).dispose()
      if (o.userData.ownMat) ((o as InstancedMesh).material as Material).dispose()
    } else if (o.userData.face) {
      o.userData.disposed = true
      const m = mesh.material as Material | undefined
      m?.dispose()
    }
    if (mesh.isMesh && isSkinned(mesh)) mesh.skeleton?.dispose()
  })
}
