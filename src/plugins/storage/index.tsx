/**
 * Chests: a decor piece (`decor:chest`, crafted at the workbench) that keeps things for you. Each chest
 * has its own slots, saved with it. A chest with things in it can't be picked up.
 */
import { FinishSchema, definePlugin, signal, t, z, type Entity } from '@sdk'
import { meantSlots } from '@shared/lostItems'
import { setupLid } from './lid'
import { isEmpty, type Slot } from './slots'
import { setupChest } from './window'
import './strings'

declare module '@sdk' {
  interface Components {
    storage?: { slots: Slot[] }
  }
}

const Config = z.object({
  chestPiece: z.string().default('decor:chest'),
  slots: z.number().int().min(1).max(80).default(30).meta({ label: 'chest slots', step: 1 }),
  /** "Put everything away" leaves these in the pockets. */
  keepTags: z.array(z.string()).default(['#core:tools']),
  /** How the lid swings: times a second there and back, and how long it goes on shaking. */
  lidBeats: z.number().min(0.1).max(6).default(1.3).meta({ step: 0.05 }),
  lidRings: z.number().min(0).max(0.95).default(0.3).meta({ step: 0.01 }),
})
export type Config = z.infer<typeof Config>

export default definePlugin({
  id: 'storage',
  version: '0.1.0',
  description: 'Сундуки: хранить вещи, которые не влезают в карманы',
  dependsOn: ['items', 'decor'],

  setup(api) {
    const cfg = api.config.define(Config)
    api.components.define(
      'storage',
      z.object({ slots: z.array(z.object({ finish: FinishSchema.optional(), id: z.string(), count: z.number().int().min(1) }).nullable()) }),
      // 2: `finish`, the paint of what lies in it (things from before have none); presents under an id that never was are the things meant
      { version: 2, migrations: { 1: (old) => meantSlots(old as { slots: Slot[] }) } },
    )
    const open = signal<Entity | null>(null)
    setupLid(api, cfg, open)

    const slotsOf = (chest: Entity): Slot[] => {
      if (!chest.storage) api.entities.set(chest, 'storage', { slots: Array.from({ length: cfg.slots }, () => null) })
      const s = chest.storage!.slots
      while (s.length < cfg.slots) s.push(null) // more slots configured since it was made
      return s
    }

    api.registry('interactions').register({
      id: 'storage:open',
      entity: 'decor',
      priority: 40,
      anim: 'none',
      sound: 'ui:open',
      label: 'chest.open',
      when: (ctx) => ctx.target?.decor?.piece === cfg.chestPiece,
      run: (ctx) => {
        open.value = ctx.target!
        api.ui.open('storage:chest')
      },
    })
    // Things inside: the chest stays put.
    api.hooks.tap('decor:canTake', (ok, { entity }) => {
      if (!ok || entity.decor?.piece !== cfg.chestPiece || !entity.storage || isEmpty(entity.storage.slots)) return ok
      api.ui.toast(t('chest.notEmpty'))
      return false
    })
    // The open chest is the one the window shows; forget it when it goes away.
    api.events.on('ui:closed', ({ id }) => id === 'storage:chest' && (open.value = null))
    api.events.on('entity:despawned', ({ entity }) => entity === open.value && (open.value = null))

    setupChest(api, { cfg, chest: open, slotsOf })
  },
})
