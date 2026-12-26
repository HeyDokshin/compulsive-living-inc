/**
 * What tools do — entries of the interaction matrix (tool × target → effect).
 * Here are the holes in the ground (either shovel fills one; the small one digs them, see landscaping) and the
 * fallbacks (a swing, a note). Trees, rocks and flowers add their own actions in the nature and garden plugins,
 * fishing and bugs in theirs: adding a tool action is one `interactions.register(...)` call, from any plugin.
 */
import { definePlugin, registerStrings, t, z } from '@sdk'

registerStrings('en', {
  Закопать: 'Fill the hole',
  'Нельзя копать': 'Can’t dig here',
  'Мешает дерево или предмет.': 'A tree or a thing is in the way.',
  'Здесь не покопать.': 'There is no digging here.',
  'Забросить удочку': 'Cast the rod',
  'Здесь рыба не водится.': 'No fish live here.',
  'Поливайте цветы — политые цветы рядом друг с другом размножаются.': 'Water the flowers: watered ones growing side by side make new ones.',
  'Взмахнуть сачком': 'Swing the net',
  'Никого не поймали.': 'Nothing caught.',
  'Взмахнуть топором': 'Swing the axe',
  'Подойдите к дереву, чтобы нарубить древесины.': 'Come up to a tree to chop some wood.',
  Взмахнуть: 'Swing',
})

const Config = z.object({
  /** How big round a hole is to one walking by (radius, blocks). */
  holeRadius: z.number().min(0.1).max(0.5).default(0.38).meta({ label: 'hole radius', step: 0.02 }),
  /** Tool notes are shown at most once per this many seconds. */
  noteCooldown: z.number().min(0).max(30).default(2.5).meta({ label: 'note cooldown (s)', step: 0.5 }),
})

/** A number per column (asked many times a tick: no strings). */
const cellKey = (x: number, z: number) => (x + 32768) * 65536 + (z + 32768)

/** A hole: where the block was, and which. */
export interface Hole {
  x: number
  y: number
  z: number
  block: string
}

export interface Holes {
  /** The hole dug in a column. */
  at(x: number, z: number): Hole | undefined
  /** Dig one: the block at (x, y, z) goes. */
  dig(x: number, y: number, z: number): boolean
  fill(x: number, z: number): boolean
}

declare module '@sdk' {
  interface Services {
    'tools:holes': Holes
  }
}

export default definePlugin({
  id: 'tools',
  version: '0.1.0',
  description: 'Действия инструментов: ямки в земле, запасные действия',
  dependsOn: ['items'],

  setup(api) {
    const cfg = api.config.define(Config)
    const interactions = api.registry('interactions')
    const dug = new Map<number, Hole>()
    const dropped = api.entities.query('item', 'transform')
    /** What was dropped into a hole hops up onto the ground it is filled with. */
    const bringUp = ({ x, y, z }: Hole) => {
      for (const e of dropped) {
        const t = e.transform
        if (Math.floor(t.x) !== x || Math.floor(t.z) !== z || t.y < y || t.y > y + 0.99) continue
        const from = { x: t.x, y: t.y, z: t.z }
        t.y = y + 1
        api.services.get('items:inventory').toss(e, from)
      }
    }
    const holes: Holes = {
      at: (x, z) => (dug.size ? dug.get(cellKey(x, z)) : undefined),
      dig(x, y, z) {
        const block = api.world.getBlock(x, y, z)
        if (!api.world.setBlock(x, y, z, api.world.AIR)) return false
        dug.set(cellKey(x, z), { x, y, z, block })
        return true
      },
      fill(x, z) {
        const h = holes.at(x, z)
        if (!h) return false
        dug.delete(cellKey(x, z))
        if (!api.world.setBlock(x, h.y, z, h.block)) return false
        bringUp(h)
        return true
      },
    }
    api.services.provide('tools:holes', holes)
    api.events.on('world:generated', () => dug.clear())
    // Holes are walked around (like in cozy island games): the air just above a hole counts as a wall. Also asked from
    // inside a room, when a place on the island is looked for (rooms have cells of their own, far off the island's).
    api.hooks.tap('movement:blocked', (blocked, { x, y, z }) => {
      if (blocked) return blocked
      const h = holes.at(x, z)
      return !!h && (y === h.y || y === h.y + 1)
    })
    api.hooks.tap('movement:round', (r, { x, y, z }) => {
      const h = holes.at(x, z)
      return h && (y === h.y || y === h.y + 1) ? cfg.holeRadius : r
    })
    // At the camera's angle the ray through a hole's mouth meets a wall, the block of the cell behind: the hole is meant.
    api.hooks.tap('world:pick', (hit, { passed }) => {
      const c = passed.find((c) => holes.at(c.x, c.z)?.y === c.y)
      return c ? { ...hit, x: c.x, y: c.y - 1, z: c.z, face: [0, 1, 0] } : hit
    })
    api.save.register<Array<[string, { y: number; block: string }]>>({
      version: 1,
      save: () => [...dug.values()].map(({ x, y, z, block }) => [`${x},${z}`, { y, block }]),
      load: (data) => {
        dug.clear()
        for (const [k, { y, block }] of data) {
          const [x = 0, z = 0] = k.split(',').map(Number)
          dug.set(cellKey(x, z), { x, y, z, block })
        }
      },
    })

    let lastNote = 0
    const note = (text: string) => {
      const now = performance.now() / 1000
      if (now - lastNote < cfg.noteCooldown) return
      lastNote = now
      api.ui.toast(t(text))
    }

    // --- shovel ---------------------------------------------------------------------------
    const blocks = api.registry('blocks')
    interactions.register({
      id: 'tools:fill_hole',
      tags: ['core:hole_fills'],
      tool: '#core:diggers',
      // (before picking up what was dropped into it: that comes up with the ground)
      priority: 110,
      label: 'Закопать',
      sound: 'core:dig',
      particles: 'core:clods',
      when: (ctx) => {
        if (api.interiors.current) return false
        const h = holes.at(ctx.x, ctx.z)
        if (!h || ctx.entities.some((e) => !e.item)) return false
        // Match either a dry dug hole (ctx.y === h.y - 1) or a water-flooded trench cell (ctx.y === h.y)
        return ctx.y === h.y - 1 || (ctx.y === h.y && blocks.isTagged(ctx.block, '#core:liquid'))
      },
      run: (ctx) => holes.fill(ctx.x, ctx.z),
    })
    // the shovel where landscaping has nothing to say about the ground: says why
    interactions.register({
      id: 'tools:shovel_refuse',
      tool: '#core:shovels',
      priority: -6,
      label: 'Нельзя копать',
      idle: true,
      sound: 'ui:close',
      particles: 'core:dust',
      run: (ctx) => {
        if (ctx.entities.length) note('Мешает дерево или предмет.')
        else note('Здесь не покопать.')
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
      tags: ['core:net_swings'],
      tool: '#core:nets',
      priority: -10,
      label: 'Взмахнуть сачком',
      idle: true,
      sound: 'core:swing',
      particles: 'core:dust',
      run: () => note('Никого не поймали.'),
    })
    interactions.register({
      id: 'tools:axe_swing',
      tool: '#core:axes',
      priority: -10,
      label: 'Взмахнуть топором',
      idle: true,
      sound: 'core:swing',
      particles: 'core:dust',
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
      particles: 'core:dust',
      run: () => undefined,
    })

    api.commands.register({
      name: 'holes',
      description: 'Сколько ямок выкопано',
      run: () => `holes: ${dug.size}`,
    })
  },
})
