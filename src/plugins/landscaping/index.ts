/**
 * Landscaping: paths and terraforming.
 * - Path kits (content/landscaping/landscaping.paths.json5) pave a cell of grass, sand or soil; the
 *   action on a path, the same kit or the big shovel in hand, lifts it and gives the kit back.
 * - The big shovel (`#core:big_shovels`, sold by Тоша) shapes the land (and digs holes, see tools): a column standing higher than you is dug
 *   down, one level with you gets a step on top — up to the world's top level (4 blocks above the
 *   ground; the 5th level only holds things put on top), never below the ground level.
 */
import { definePlugin, z, type RegistryEntry } from '@sdk'
import { terraformOp, terraformStep } from './terraform'

export interface PathDef extends RegistryEntry {
  name: string
  block: string
  price: number
}

declare module '@sdk' {
  interface Registries {
    'landscaping:paths': PathDef
  }
}

const Config = z.object({
  /** Blocks a path can replace. */
  pavable: z.array(z.string()).default(['core:grass', 'core:sand', 'core:dirt']),
  pathStack: z.number().int().min(1).max(99).default(30).meta({ label: 'path stack', step: 1 }),
  /** Blocks on top of the island as made (the world's levels cap it: at most 4 above the ground). */
  maxUp: z.number().int().min(0).max(8).default(4).meta({ label: 'raise up to', step: 1 }),
  maxDown: z.number().int().min(0).max(8).default(1).meta({ label: 'dig down to', step: 1 }),
  /** Raised ground: grass on top, soil under it. */
  top: z.string().default('core:grass'),
  under: z.string().default('core:dirt'),
})

/**
 * Heights of the island as generated: terraforming stays within a few blocks of them. Outside the
 * plugin: it outlives a reload of it (content edited in the game doesn't generate the island again).
 */
let original: Int16Array | null = null

export default definePlugin({
  id: 'landscaping',
  version: '0.1.0',
  description: 'Дорожки и терраформинг большой лопатой',
  dependsOn: ['items', 'tools'],

  setup(api) {
    const cfg = api.config.define(Config)
    const paths = api.createRegistry<PathDef>(
      'landscaping:paths',
      z.looseObject({ id: z.string(), name: z.string(), block: z.string(), price: z.number().int().min(0).default(50) }) as never,
    )
    const inventory = () => api.services.get('items:inventory')
    const byBlock = () => new Map(paths.all().map((p) => [p.block, p]))

    const registerItems = () => {
      const items = api.registry('items')
      for (const p of paths.all()) {
        if (items.has(p.id)) continue
        items.register({
          id: p.id,
          name: p.name,
          description: 'Проложите дорожку: действие на траве, песке или земле.',
          stack: cfg.pathStack,
          price: p.price,
          icon: { block: p.block },
          tags: ['landscaping:paths', 'landscaping:path_tools'],
        })
      }
    }
    api.events.on('content:loaded', registerItems)
    registerItems()

    // What each paved cell was before (to give it back), saved with the island.
    const under = new Map<string, string>()
    const key = (x: number, z: number) => `${x},${z}`
    api.save.register<Array<[string, string]>>({
      version: 1,
      save: () => [...under],
      load: (d) => {
        under.clear()
        for (const [k, v] of d) under.set(k, v)
      },
    })
    api.events.on('world:generated', () => {
      const sx = api.world.sizeX
      original = new Int16Array(sx * api.world.sizeZ)
      for (let z = 0; z < api.world.sizeZ; z++) for (let x = 0; x < sx; x++) original[x + z * sx] = api.world.surfaceY(x, z)
      under.clear()
    })

    const occupied = (x: number, z: number) => {
      if (api.world.blockerAt(x, z)) return true
      for (const e of api.entities.world.with('transform')) if (Math.floor(e.transform.x) === x && Math.floor(e.transform.z) === z) return true
      return false
    }
    const outdoors = () => !api.interiors.current

    const interactions = api.registry('interactions')
    interactions.register({
      id: 'landscaping:pave',
      tool: '#landscaping:paths',
      priority: 25,
      label: 'Проложить дорожку',
      sound: 'core:dig',
      particles: 'core:clods',
      particleColor: 'block',
      when: (ctx) => {
        const p = paths.get(ctx.held ?? '')
        if (!p || !outdoors() || ctx.block === p.block) return false
        const paved = byBlock().has(ctx.block)
        return (paved || cfg.pavable.includes(ctx.block)) && api.world.getBlock(ctx.x, ctx.y + 1, ctx.z) === api.world.AIR && !api.world.blockerAt(ctx.x, ctx.z)
      },
      run: (ctx) => {
        const p = paths.get(ctx.held!)!
        if (inventory().remove(ctx.actor, p.id, 1) < 1) return false
        const prev = byBlock().get(ctx.block)
        if (prev) {
          // repaving gives the old kit back
          if (inventory().add(ctx.actor, prev.id, 1, { quiet: true }) > 0) inventory().spawnDrop(prev.id, 1, ctx.x + 0.5, ctx.y + 1, ctx.z + 0.5)
        } else under.set(key(ctx.x, ctx.z), ctx.block)
        api.world.setBlock(ctx.x, ctx.y, ctx.z, p.block)
      },
    })
    interactions.register({
      id: 'landscaping:unpave',
      tool: '#landscaping:path_tools',
      button: 'secondary',
      priority: 30,
      label: 'Снять дорожку',
      sound: 'core:dig',
      particles: 'core:clods',
      particleColor: 'block',
      when: (ctx) => outdoors() && byBlock().has(ctx.block),
      run: (ctx) => {
        const p = byBlock().get(ctx.block)!
        if (inventory().add(ctx.actor, p.id, 1, { quiet: true }) > 0) {
          api.ui.toast('Карманы полны')
          return false
        }
        api.world.setBlock(ctx.x, ctx.y, ctx.z, under.get(key(ctx.x, ctx.z)) ?? cfg.top)
        under.delete(key(ctx.x, ctx.z))
      },
    })

    const opAt = (ctx: { actor: { transform?: { y: number } }; x: number; z: number; y: number; block: string }) => {
      if (!outdoors() || !original || !cfg.pavable.includes(ctx.block) || occupied(ctx.x, ctx.z)) return null
      if (api.hooks.run('movement:blocked', false, { x: ctx.x, y: ctx.y + 1, z: ctx.z })) return null // a hole, a tree…
      const stand = ctx.y + 1
      // the top level only holds things put on top; the ground level is where the sea is
      const limits = { maxUp: cfg.maxUp, maxDown: cfg.maxDown, maxHeight: api.world.topY, minHeight: api.world.ground - 1 }
      return terraformOp(stand, ctx.actor.transform?.y ?? stand, original[ctx.x + ctx.z * api.world.sizeX] ?? stand, limits, api.world.tier)
    }
    interactions.register({
      id: 'landscaping:terraform_refuse',
      tool: '#core:big_shovels',
      priority: -5,
      idle: true,
      label: 'Здесь не изменить',
      sound: 'ui:close',
      particles: 'core:dust',
      run: (ctx) => {
        const text = byBlock().has(ctx.block)
          ? 'Сначала снимите дорожку.'
          : !outdoors() || !cfg.pavable.includes(ctx.block)
            ? 'Тут землю не изменить.'
            : occupied(ctx.x, ctx.z)
              ? 'Здесь что-то стоит.'
              : 'Выше или ниже уже нельзя.'
        api.ui.toast(text)
      },
    })
    // on level ground there is a hole to dig as well (the main thing): raising is the other thing to do
    const stepAt = (ctx: { actor: { transform?: { y: number } }; y: number }) => terraformStep(ctx.y + 1, ctx.actor.transform?.y ?? ctx.y + 1, api.world.tier)
    const terraform = { tool: '#core:big_shovels', sound: 'core:dig', particles: 'core:clods', particleColor: 'block' as const }
    interactions.register({
      ...terraform,
      id: 'landscaping:raise',
      button: 'secondary',
      priority: 20,
      label: 'Насыпать',
      when: (ctx) => opAt(ctx) === 'raise',
      run: (ctx) => {
        const n = stepAt(ctx)
        if (ctx.block === cfg.top) api.world.setBlock(ctx.x, ctx.y, ctx.z, cfg.under)
        for (let i = 1; i < n; i++) api.world.setBlock(ctx.x, ctx.y + i, ctx.z, ctx.block === cfg.top ? cfg.under : ctx.block)
        return api.world.setBlock(ctx.x, ctx.y + n, ctx.z, ctx.block === cfg.under ? cfg.top : ctx.block)
      },
    })
    interactions.register({
      ...terraform,
      id: 'landscaping:lower',
      priority: 20,
      label: 'Срыть',
      when: (ctx) => opAt(ctx) === 'lower',
      run: (ctx) => {
        const n = stepAt(ctx)
        for (let i = 0; i < n; i++) if (!api.world.setBlock(ctx.x, ctx.y - i, ctx.z, api.world.AIR)) return false
        // the new top is like the old one
        return api.world.setBlock(ctx.x, ctx.y - n, ctx.z, ctx.block)
      },
    })
  },
})
