/**
 * Eating: fruit, dishes and drinks (from the hands or the pockets) give strength, up to so many
 * portions a day. Each makes running faster; heavy work (felling a tree) spends them through the
 * `energy:meter` service.
 */
import { definePlugin, signal, t, ui, z, type Entity, type InteractionContext } from '@sdk'
import { eat, isLate, runBoost, spend, type Eaten } from './meter'
import './strings'

declare module '@sdk' {
  interface Components {
    energy?: Eaten
  }
  interface Services {
    'energy:meter': EnergyMeter
  }
}

export interface EnergyMeter {
  /** Portions an actor has eaten and not spent. */
  eaten(actor: Entity): number
  /** Spend portions on something hard; false (nothing spent) if there aren't enough. */
  spend(actor: Entity, n: number): boolean
}

const Config = z.object({
  /** Portions one can eat. */
  max: z.number().int().min(1).max(50).default(10).meta({ step: 1 }),
  /** Share of the running speed each portion adds. */
  runPerPortion: z.number().min(0).max(0.5).default(0.05).meta({ label: 'run per portion', step: 0.01 }),
  /** With nothing eaten one is tired late at night: between these hours the back is bent and the head hangs. */
  tired: z
    .object({
      from: z.number().min(0).max(24).default(23).meta({ label: 'from (h)', step: 0.25 }),
      to: z.number().min(0).max(24).default(5).meta({ label: 'to (h)', step: 0.25 }),
      share: z.number().min(0).max(1.5).default(1).meta({ step: 0.05 }),
    })
    .prefault({}),
  /** What can be eaten. */
  food: z.array(z.string()).default(['#core:fruits', '#kitchen:dishes', '#kitchen:drinks']),
  /** Things done with food in hand that eating it is offered beside, as the other choice. */
  beside: z.array(z.string()).default(['nature:plant_fruit']),
})

export default definePlugin({
  id: 'energy',
  version: '0.1.0',
  description: 'Еда: сытость, от неё бегается быстрее и хватает сил на тяжёлую работу',
  dependsOn: ['items', 'player'],
  optionalDependsOn: ['nature', 'kitchen'],

  setup(api) {
    const cfg = api.config.define(Config)
    const items = api.registry('items')
    const blocks = api.registry('blocks')
    const inventory = api.services.get('items:inventory')
    api.components.define('energy', z.object({ eaten: z.number().int().min(0) }))

    const version = signal(0)
    const meterOf = (a: Entity): Eaten => {
      if (!a.energy) api.entities.set(a, 'energy', { eaten: 0 })
      return a.energy!
    }
    api.services.provide('energy:meter', {
      eaten: (a) => a.energy?.eaten ?? 0,
      spend: (a, n) => {
        const ok = spend(meterOf(a), n)
        if (ok) version.value++
        return ok
      },
    })

    const isFood = (id: string | null): id is string => !!id && cfg.food.some((ref) => (ref.startsWith('#') ? items.isTagged(id, ref) : ref === id))
    /** Eat one of `id` from the pockets. */
    const eatOne = (actor: Entity, id: string): boolean => {
      const m = meterOf(actor)
      if (m.eaten >= cfg.max) {
        api.ui.toast(t('energy.full'))
        return false
      }
      if (inventory.remove(actor, id, 1) !== 1) return false
      eat(m, cfg.max)
      version.value++
      api.ui.toast(t('energy.yum'))
      return true
    }

    api.hooks.tap('movement:speed', (speed, { entity, gait }) =>
      gait === 'run' && entity.energy ? speed * runBoost(entity.energy.eaten, cfg.runPerPortion) : speed,
    )
    // a new day starts hungry
    api.events.on('time:day', () => {
      for (const e of api.entities.query('player')) if (e.energy) e.energy.eaten = 0
      version.value++
    })
    api.events.on('session:started', () => void version.value++)

    const eaters = api.entities.query('player', 'view')
    api.systems.add({
      id: 'tired',
      phase: 'frame',
      run: () => {
        const share = isLate(api.time.hour, cfg.tired) ? cfg.tired.share : 0
        for (const e of eaters) api.render.models.skinned(e.view)?.tire(e.energy?.eaten ? 0 : share)
      },
    })

    // --- from the hands -------------------------------------------------------------------------
    const nameOf = (id: string) => t(items.get(id)?.name ?? id)
    const eating = {
      anim: 'pickup',
      sound: 'core:eat',
      particles: 'core:munch',
      label: (ctx: InteractionContext) => t('energy.eatWhat', { name: nameOf(ctx.held!) }),
      run: (ctx: InteractionContext) => eatOne(ctx.actor, ctx.held!),
    } as const
    // a click far away only walks there: one doesn't eat on the way
    api.registry('interactions').register({ ...eating, id: 'energy:eat', priority: -50, near: true, when: (ctx) => isFood(ctx.held) })
    /** Is there something else to do here with the food in hand (plant it)? Then one chooses. */
    const another = (ctx: InteractionContext) =>
      cfg.beside.some((id) => {
        const def = api.registry('interactions').get(id)
        if (!def || (def.block && !(def.block.startsWith('#') ? blocks.isTagged(ctx.block, def.block) : def.block === ctx.block))) return false
        return !def.when || def.when(ctx)
      })
    api.registry('interactions').register({ ...eating, id: 'energy:eat_instead', button: 'secondary', when: (ctx) => isFood(ctx.held) && another(ctx) })

    // --- from the pockets -----------------------------------------------------------------------
    api.registry('items:actions').register({
      id: 'energy:eat',
      label: () => t('energy.eat'),
      when: (_actor, id) => isFood(id),
      run: (actor, id) => {
        if (eatOne(actor, id)) api.audio.play('core:eat', { at: actor.transform })
      },
    })

    // --- how full one is -------------------------------------------------------------------------
    api.ui.slot('hud.topRight', () => <Meter />, { order: 5 }) // (always there once one has eaten: over the quiet ones, which come and go)
    function Meter() {
      version.value
      let n = 0
      for (const e of api.entities.query('player')) n = e.energy?.eaten ?? 0
      if (!n) return null
      return (
        <ui.Pill title={t('energy.title', { n, max: cfg.max })}>
          <ui.Icon name="apple" size={26} />
          <span style={{ display: 'inline-flex', gap: '3px' }} role="meter" aria-valuemin={0} aria-valuemax={cfg.max} aria-valuenow={n}>
            {Array.from({ length: cfg.max }, (_, i) => (
              <span key={i} style={{ width: '7px', height: '16px', borderRadius: '4px', background: i < n ? 'var(--sh-accent)' : 'rgba(255, 255, 255, .6)' }} />
            ))}
          </span>
        </ui.Pill>
      )
    }

    api.commands.register({
      name: 'eat',
      description: 'Сытость игрока: eat 5',
      usage: '<n>',
      run: ([n]) => {
        for (const e of api.entities.query('player')) meterOf(e).eaten = Math.max(0, Math.min(cfg.max, Math.round(Number(n ?? 1)) || 0))
        version.value++
        return 'ok'
      },
    })
  },
})
