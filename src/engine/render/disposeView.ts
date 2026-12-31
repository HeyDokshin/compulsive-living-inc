import type { Mesh, Object3D } from 'three'
import { isSkinned, type SkinnedAnim } from '../models/SkinnedLibrary'
import { disposeGhost } from './ghost'

/** Free what a view alone holds (its skeleton, its materials); what it shares with others stays. */
export function disposeView(view: Object3D): void {
  disposeGhost(view)
  ;(view.userData.skinned as (SkinnedAnim & { dispose?: () => void }) | undefined)?.dispose?.()
  ;(view.userData.dispose as (() => void) | undefined)?.()
  view.traverse((o) => {
    const mesh = o as Mesh
    if (mesh.isMesh && isSkinned(mesh)) mesh.skeleton?.dispose()
  })
}
