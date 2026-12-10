/**
 * What tools do — entries of the interaction matrix (tool × target → effect).
 * The big shovel digs holes, either shovel fills them; trees, rocks and flowers add their own actions in the
 * nature and garden plugins, fishing and bugs in theirs; here are the fallbacks (a swing, a note). Adding a tool action is one
 * `interactions.register(...)` call, from any plugin.
 */
import { definePlugin, z, type Entity } from '@sdk'

const Config = z.object({
  /** The ground dug is this close (blocks) to the level one stands on. */
  digLevel: z.number().min(0.1).max(2).default(0.5).meta({ label: 'dig level', step: 0.1 }),
  /** How big round a hole is to one walking by (radius, blocks). */
  holeRadius: z.number().min(0.1).max(0.5).default(0.38).meta({ label: 'hole radius', step: 0.02 }),
  /** Tool notes are shown at most once per this many seconds. */
  noteCooldown: z.number().min(0).max(30).default(2.5).meta({ label: 'note cooldown (s)', step: 0.5 }),
})

/** The cells a hole is dug between. */
const AROUND = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const

interface Hole {
  y: number
  block: string
}

export default definePlugin({
  id: 'tools',
  version: '0.1.0',
  description: 'Действия инструментов: большая лопата копает, запасные действия для остальных',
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
    api.hooks.tap('movement:round', (r, { x, y, z }) => {
      if (!holes.size) return r
      const h = holes.get(key(x, z))
      return h && y === h.y + 1 ? cfg.holeRadius : r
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
    const blocks = api.registry('blocks')
    interactions.register({
      id: 'tools:fill_hole',
      tool: '#core:diggers',
      priority: 20,
      label: 'Закопать',
      sound: 'core:dig',
      particles: 'core:clods',
      when: (ctx) => {
        const h = holes.get(key(ctx.x, ctx.z))
        if (!h || ctx.entities.length > 0) return false
        // Match either a dry dug hole (ctx.y === h.y - 1) or a water-flooded trench cell (ctx.y === h.y)
        return ctx.y === h.y - 1 || (ctx.y === h.y && blocks.isTagged(ctx.block, '#core:liquid'))
      },
      run: (ctx) => {
        const h = holes.get(key(ctx.x, ctx.z))!
        holes.delete(key(ctx.x, ctx.z))
        return api.world.setBlock(ctx.x, h.y, ctx.z, h.block)
      },
    })
    // A hole is a hole, not a landscaping job: on the level one stands on, with ground all around it
    // (never a bite out of a ledge, never a channel for the water to come in).
    const digsAt = (ctx: { actor: Entity; x: number; y: number; z: number }) =>
      Math.abs(ctx.actor.transform!.y - (ctx.y + 1)) < cfg.digLevel &&
      AROUND.every(([dx, dz]) => api.world.isSolid(ctx.x + dx, ctx.y, ctx.z + dz) || holes.has(key(ctx.x + dx, ctx.z + dz)))
    interactions.register({
      id: 'tools:dig',
      tool: '#core:big_shovels',
      block: '#core:diggable',
      priority: 10,
      label: 'Выкопать ямку',
      sound: 'core:dig',
      particles: 'core:clods',
      particleColor: 'block',
      when: (ctx) => {
        if (ctx.entities.length || holes.has(key(ctx.x, ctx.z)) || ctx.y < 1) return false
        return digsAt(ctx)
      },
      run: (ctx) => {
        if (!api.world.setBlock(ctx.x, ctx.y, ctx.z, api.world.AIR)) return false
        holes.set(key(ctx.x, ctx.z), { y: ctx.y, block: ctx.block })
      },
    })
    // Friendly shovel refusal feedback (A4 + A7): explains why a cell can't be dug with a soft thud & dust puff
    interactions.register({
      id: 'tools:shovel_refuse',
      tool: '#core:diggers',
      priority: -5,
      label: 'Нельзя копать',
      idle: true,
      sound: 'ui:close',
      particles: 'core:dust',
      run: (ctx) => {
        if (ctx.entities.length) note('Мешает дерево или предмет.')
        else if (ctx.y < 1 || holes.has(key(ctx.x, ctx.z))) note('Ниже копать нельзя.')
        else if (api.registry('items').isTagged(ctx.held ?? '', '#core:shovels') && blocks.isTagged(ctx.block, '#core:diggable'))
          note('Землю копают большой лопатой.')
        else if (blocks.isTagged(ctx.block, '#core:diggable')) note('У самого края не копается: отойдите на ровное место.')
        else note('Здесь слишком твёрдо для лопаты.')
      },
    })

    // Shovel target ghost preview (A4): shows the exact block that will be dug (amber) or filled (mint)
    const T = api.render.three
    const ghostGeo = new T.BoxGeometry(0.96, 0.96, 0.96)
    const ghostMat = api.render.stylize(new T.MeshBasicMaterial({ color: '#f5b855', transparent: true, opacity: 0.24, depthWrite: false }))
    const ghostMesh = api.render.add(new T.Mesh(ghostGeo, ghostMat))
    const edgeGeo = new T.EdgesGeometry(ghostGeo)
    const edgeMat = api.render.stylize(new T.LineBasicMaterial({ color: '#ffe6b0', transparent: true, opacity: 0.85, depthWrite: false }))
    const ghostEdges = new T.LineSegments(edgeGeo, edgeMat)
    ghostMesh.add(ghostEdges)
    ghostMesh.visible = false
    ghostMesh.renderOrder = 4
    let targetCell: { x: number; y: number; z: number } | null = null
    api.events.on('player:target', (e) => {
      targetCell = { x: e.x, y: e.y, z: e.z }
    })
    api.systems.add({
      id: 'shovel_ghost',
      outdoors: true,
      phase: 'render',
      run: () => {
        if (!targetCell || api.interiors.current || api.ui.modalOpen.value) {
          ghostMesh.visible = false
          return
        }
        const player = [...api.entities.world.with('player', 'transform')][0]
        if (!player) {
          ghostMesh.visible = false
          return
        }
        const held = api.services.has('items:inventory') ? api.services.get('items:inventory').held(player) : null
        if (!held || !api.registry('items').isTagged(held, '#core:diggers')) {
          ghostMesh.visible = false
          return
        }
        const ctx = api.interactions.at(player, targetCell.x, targetCell.z)
        const rule = api.interactions.find(ctx)
        if (rule?.id === 'tools:dig') {
          ghostMat.color.set('#f5b855')
          edgeMat.color.set('#ffe6b0')
          ghostMesh.position.set(ctx.x + 0.5, ctx.y + 0.5, ctx.z + 0.5)
          ghostMesh.visible = true
        } else if (rule?.id === 'tools:fill_hole') {
          const h = holes.get(key(ctx.x, ctx.z))
          if (h) {
            ghostMat.color.set('#7fd4a8')
            edgeMat.color.set('#d8ffeb')
            ghostMesh.position.set(ctx.x + 0.5, h.y + 0.5, ctx.z + 0.5)
            ghostMesh.visible = true
          } else ghostMesh.visible = false
        } else {
          ghostMesh.visible = false
        }
      },
    })
    api.onDispose(() => {
      ghostMesh.removeFromParent()
      ghostGeo.dispose()
      ghostMat.dispose()
      edgeGeo.dispose()
      edgeMat.dispose()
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
      run: () => `holes: ${holes.size}`,
    })
  },
})
