/** A first try of the shovel: a spot near home is marked until a hole is dug there (or the hint is put away). */
import { signal, type Entity, type PluginApi, type Services } from '@sdk'
import type { OnboardingConfig } from './config'

type THREE = PluginApi['render']['three']

interface Deps {
  player: () => Entity | undefined
  inventory: () => Services['items:inventory']
  /** The introduction's marker and a scratch vector of its own. */
  marker: InstanceType<THREE['Object3D']>
  ndc: InstanceType<THREE['Vector3']>
}

/** The action the practice is for: digging a hole, with whoever's shovel. */
const HOLES = '#core:holes'

export function setupPractice(api: PluginApi, cfg: OnboardingConfig, { player, inventory, marker, ndc }: Deps) {
  const cam = api.render.camera
  const acts = api.registry('interactions')
  const practice = signal<{ x: number; z: number } | null>(null)
  const practiceShown = signal(false)
  let practiceLeft = 0
  const startPractice = () => {
    const p = player()
    if (!p?.transform || inventory().count(p, 'core:shovel') === 0) return
    const from = { x: Math.floor(p.transform.x), z: Math.floor(p.transform.z) }
    for (let r = 1; r <= 4; r++)
      for (let dz = -r; dz <= r; dz++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue
          const x = from.x + dx
          const z = from.z + dz
          const ctx = api.interactions.at(p, x, z)
          const found = api.interactions.find({ ...ctx, held: 'core:shovel', via: 'click' })
          if (!found || !acts.isTagged(found.id, HOLES)) continue
          if (!api.walk.path(from, { to: { x, z } })) continue
          practice.value = { x, z }
          practiceLeft = cfg.practiceSeconds
          return
        }
  }
  const endPractice = () => {
    practice.value = null
    practiceShown.value = false
  }
  api.events.on('interaction:performed', ({ id, ctx }) => {
    if (ctx.actor.player && acts.isTagged(id, HOLES)) endPractice()
  })
  api.events.on('interior:changed', ({ id }) => {
    if (id) endPractice()
  })
  api.systems.add({
    id: 'practice-marker',
    phase: 'render',
    run: ({ dt }) => {
      const cell = practice.value
      if (!cell) return
      if (api.interiors.current || api.interiors.changing || api.ui.cinema.value || cam.shotWeight) return
      if (!api.ui.modalOpen.value && (practiceLeft -= dt) <= 0) return endPractice()
      const { x, z } = cell
      marker.position.set(x + 0.5, api.world.surfaceY(x, z) + api.render.ground.lift(x + 0.5, z + 0.5) + 1.25, z + 0.5)
      ndc.copy(marker.position).project(cam.camera)
      const visible = Math.abs(ndc.x) < 0.9 && Math.abs(ndc.y) < 0.8 && Math.abs(ndc.z) < 1
      if (visible) practiceShown.value = true
      marker.visible = visible
      marker.scale.setScalar(cfg.leadScale)
    },
  })
  return { at: practice, shown: practiceShown, start: startPractice, end: endPractice }
}
