/** Who the newcomer meets: Капа (one of the visitors) and Ося, who rows the boat and is only here for the introduction. */
import type { Entity, PluginApi } from '@sdk'
import type { OnboardingConfig } from './config'

export function setupCast(api: PluginApi, cfg: OnboardingConfig) {
  const visitors = () => api.services.get('visitors:people')
  /** Ося while she is about (looked up every frame: kept at hand). */
  let osyaE: Entity | undefined
  const actor = (role: 'kapa' | 'osya'): Entity | undefined => {
    if (role === 'kapa') return visitors().get('kapa')
    const e = osyaE
    return e && api.entities.world.has(e) ? e : undefined
  }
  const spawnOsya = (at: { x: number; y: number; z: number; rotY: number }) => {
    const c = cfg.cast.osya
    return (osyaE = api.entities.spawn({
      name: c.name,
      transform: { ...at },
      model: {
        shape: 'rig',
        ref: 'core:chibi',
        palette: c.colors,
        parts: { head: c.head },
        ...(c.skin ? { skin: c.skin } : {}),
        size: [1, 1, 1],
        color: '#fff',
        anchor: 'bottom',
      },
      biped: { speed: 0 },
      introActor: { role: 'osya' },
    }))
  }
  const clearCast = () => {
    for (const e of [...api.entities.world.with('introActor')]) api.entities.despawn(e)
    osyaE = undefined
    visitors().dismiss('kapa')
  }
  return { actor, spawnOsya, clearCast }
}
