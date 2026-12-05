/**
 * What tools do — entries of the interaction matrix (tool × target → effect).
 * The shovel really digs and fills holes; trees, rocks and flowers add their own actions in the
 * nature and garden plugins, fishing and bugs in theirs; here are the fallbacks (a swing, a note). Adding a tool action is one
 * `interactions.register(...)` call, from any plugin.
 */
import { definePlugin, z } from '@sdk'

const Config = z.object({
  /** Tool notes are shown at most once per this many seconds. */
  noteCooldown: z.number().min(0).max(30).default(2.5).meta({ label: 'note cooldown (s)', step: 0.5 }),
})

interface Hole {
  y: number
  block: string
}

export default definePlugin({
  id: 'tools',
  version: '0.1.0',
  description: 'Действия инструментов: лопата копает, запасные действия для остальных',
  dependsOn: ['items'],

  setup(api) {
    const cfg = api.config.define(Config)
    const interactions = api.registry('interactions')
    const holes = new Map<string, Hole>()
    const key = (x: number, z: number) => `${x},${z}`
    api.events.on('world:generated', () => holes.clear())
    // Holes are walked around (like in cozy island games): the air just above a hole counts as a wall.
    api.hooks.tap('movement:blocked', (blocked, { x, y, z }) => {
      if (blocked) return blocked
      const h = holes.get(key(x, z))
      return !!h && (y === h.y || y === h.y + 1)
    })
    api.save.register<Array<[string, Hole]>>({
      version: 1,
      save: () => [...holes],
      load: (data) => {
        holes.clear()
        for (const [k, h] of data) holes.set(k, h)
      },
    })

    let lastNote = 0
    const note = (text: string) => {
      const now = performance.now() / 1000
      if (now - lastNote < cfg.noteCooldown) return
      lastNote = now
      api.ui.toast(text)
    }

    // --- shovel ---------------------------------------------------------------------------
    interactions.register({
      id: 'tools:fill_hole',
      tool: '#core:shovels',
      priority: 20,
      label: 'Закопать',
      sound: 'core:dig',
      particles: 'core:clods',
      when: (ctx) => {
        const h = holes.get(key(ctx.x, ctx.z))
        return !!h && ctx.y === h.y - 1 && ctx.entities.length === 0
      },
      run: (ctx) => {
        const h = holes.get(key(ctx.x, ctx.z))!
        holes.delete(key(ctx.x, ctx.z))
        return api.world.setBlock(ctx.x, h.y, ctx.z, h.block)
      },
    })
    interactions.register({
      id: 'tools:dig',
      tool: '#core:shovels',
      block: '#core:diggable',
      priority: 10,
      label: 'Копать',
      sound: 'core:dig',
      particles: 'core:clods',
      particleColor: 'block',
      when: (ctx) => {
        if (ctx.entities.length || holes.has(key(ctx.x, ctx.z)) || ctx.y < 1) return false
        // only where the actor stands about level with the ground
        const t = ctx.actor.transform!
        return Math.abs(t.y - (ctx.y + 1)) <= 1
      },
      run: (ctx) => {
        if (!api.world.setBlock(ctx.x, ctx.y, ctx.z, api.world.AIR)) return false
        holes.set(key(ctx.x, ctx.z), { y: ctx.y, block: ctx.block })
      },
    })

    // --- fallbacks: what a tool does when no plugin has anything better ---------------------
    interactions.register({
      id: 'tools:cast',
      tool: '#core:rods',
      block: '#core:liquid',
      label: 'Забросить удочку',
      idle: true,
      sound: 'core:splash',
      particles: 'core:splash',
      run: () => note('Здесь рыба не водится.'),
    })
    interactions.register({
      id: 'tools:water',
      tool: '#core:watering_cans',
      block: '#core:flora_soil',
      label: 'Полить',
      idle: true,
      sound: 'core:splash',
      particles: 'core:splash',
      run: () => note('Поливайте цветы — политые цветы рядом друг с другом размножаются.'),
    })
    interactions.register({
      id: 'tools:net_swing',
      tool: '#core:nets',
      priority: -10,
      label: 'Взмахнуть сачком',
      idle: true,
      sound: 'core:swing',
      run: () => note('Никого не поймали.'),
    })
    interactions.register({
      id: 'tools:axe_swing',
      tool: '#core:axes',
      priority: -10,
      label: 'Взмахнуть топором',
      idle: true,
      sound: 'core:swing',
      run: () => note('Подойдите к дереву, чтобы нарубить древесины.'),
    })
    // Any tool, nothing to do: just a swing (keeps the controls feeling alive).
    interactions.register({
      id: 'tools:swing',
      tool: '#core:tools',
      priority: -100,
      label: 'Взмахнуть',
      idle: true,
      sound: 'core:swing',
      run: () => undefined,
    })

    api.commands.register({
      name: 'holes',
      description: 'Сколько ямок выкопано',
      run: () => `holes: ${holes.size}`,
    })
  },
})
