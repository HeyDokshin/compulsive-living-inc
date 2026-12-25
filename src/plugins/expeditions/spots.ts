/** The places on an islet where someone of its wildlife is to be caught, and the insect that sits there. */
import type { PluginApi } from '@sdk'
import { SittingInsect } from '@shared/insectSits'

type Obj = ReturnType<PluginApi['render']['models']['rig']>

export interface Spot {
  x: number
  y: number
  z: number
  species: string | null
  /** Seconds until someone new comes. */
  wait: number
  obj: Obj | null
  sits: SittingInsect | null
  t: number
}

/** Nobody is there any more. */
export function leave(spot: Spot): void {
  spot.obj?.removeFromParent()
  ;(spot.obj?.userData as { dispose?: () => void } | undefined)?.dispose?.()
  spot.obj = null
  spot.sits = null
}

/** One of these sits there, on its own feet; false: its model has none to stand on. */
export function sit(api: PluginApi, spot: Spot, s: { model: string; flap: string }): boolean {
  const def = api.registry('models').get(s.model)?.insect
  const rig = api.registry('rigs').get(s.model)
  if (!def || !rig) return false
  spot.obj = api.render.models.rig(s.model)
  // (no two of them turn together)
  spot.sits = new SittingInsect(spot.obj, def, rig, spot.x * 3, rig.scale, s.flap === 'flutter', spot.z * 7)
  return true
}
