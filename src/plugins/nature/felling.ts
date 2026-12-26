/** An axe and a tree: wood by the blow, and with enough of them it comes down and leaves a stump, to be dug out. */
import { t as tr, type Entity, type PluginApi } from '@sdk'
import { feet, freeCellsAround } from './cells'
import type { Config } from './config'
import { chop, cut, shake, type GrowthRules } from './growth'
import type { treeMotion } from './motion'
import type { TreeSize } from './size'

interface Woods {
  /** The sizes of a grown tree. */
  size(): TreeSize
  rules(): GrowthRules
  fruitOf(tree: Entity): string | undefined
  blocked: { has(k: string): boolean }
  motion: ReturnType<typeof treeMotion>
  /** Leaves come off it; their colours. */
  leaves(tree: Entity, amount?: number): void
  colors(tree: Entity): string[]
  snowOff(tree: Entity): void
  bringDown(tree: Entity, item: string, count: number, by: Entity, sound: string): Entity[]
  updateTree(tree: Entity): void
  updateStump(stump: Entity): void
}

export function setupFelling(api: PluginApi, cfg: Config, woods: Woods): void {
  const items = () => api.services.get('items:inventory')
  const interactions = api.registry('interactions')
  const { motion } = woods

  // What a felled tree leaves is drawn as nothing on a new island is: it is made ready while the island loads.
  const drawn = (ref: string) => ({ shape: 'voxel' as const, ref, size: [1, 1, 1] as [number, number, number], color: '#ccc', anchor: 'bottom' as const })
  api.events.on('plugin:loaded', ({ id }) => {
    if (id !== api.id) return
    const left = [
      'core:wood',
      ...api
        .registry('nature:trees')
        .all()
        .flatMap((k) => k.fruitItem ?? []),
    ]
    const models = left.flatMap((item) => api.registry('items').get(item)?.model ?? [])
    api.render.views.expect([{ ...drawn('nature:stump'), instanced: true }, ...models.map(drawn)])
  })

  interactions.register({
    id: 'nature:chop',
    tool: '#core:axes',
    entity: 'tree',
    priority: 40,
    label: 'Рубить',
    when: (ctx) => ctx.target!.tree!.stage === 2,
    sound: 'nature:chop',
    particles: 'nature:chips',
    run: (ctx) => {
      const e = ctx.target!
      const today = api.time.dayIndex
      motion.sway(e, ctx.actor)
      woods.snowOff(e)
      woods.leaves(e, cfg.wobble.chopLeaves)
      const gave = chop(e.tree!, today, woods.rules())
      if (gave) {
        const cell = aside(freeCellsAround(api, e, woods.blocked, 3, ctx.actor), e, ctx.actor) ?? feet(ctx.actor)
        const wood = items().spawnDrop('core:wood', 1, cell.x + 0.5, cell.y, cell.z + 0.5)
        const { x, y, z } = e.transform!
        items().toss(wood, { x, y: y + cfg.spring.tree, z })
      }
      if (e.tree!.native || e.tree!.old) {
        if (!gave) api.ui.toast(tr('Сегодня это дерево уже отдало всю древесину. Пусть растёт: оно здесь родное'))
        return
      }
      // one who has eaten brings it down; hungry, one only gathers its wood
      const meter = api.services.find('energy:meter') ?? null
      if (!meter || meter.eaten(ctx.actor) < cfg.fell.cost) {
        if (!gave) api.ui.toast(tr('Сегодня это дерево уже отдало всю древесину. Перекусите — и его можно будет срубить'))
        return
      }
      if (cut(e.tree!, today, cfg.fell.blows)) {
        meter.spend(ctx.actor, cfg.fell.cost)
        fell(e, ctx.actor)
      }
    },
  })

  /** Down it comes: what hung on it lies about, a stump is left. */
  const fell = (e: Entity, by: Entity) => {
    const t = { ...e.transform! }
    const fruit = woods.fruitOf(e)
    const n = shake(e.tree!, api.time.dayIndex, woods.rules())
    woods.leaves(e)
    api.audio.play('nature:fell', { at: t })
    if (fruit) woods.bringDown(e, fruit, n, by, 'nature:fruit_drop')
    // (it comes down without what has just dropped off it)
    woods.updateTree(e)
    motion.fell(e, by, woods.size(), woods.colors(e))
    api.entities.despawn(e)
    const stump = api.entities.spawn('nature:stump', { transform: t })
    woods.updateStump(stump)
    motion.stump(stump)
  }

  interactions.register({
    id: 'nature:dig_stump',
    tool: '#core:shovels',
    entity: 'stump',
    priority: 40,
    label: 'Выкопать пень',
    sound: 'core:dig',
    particles: 'core:clods',
    run: (ctx) => api.entities.despawn(ctx.target!),
  })
}

/** Of these cells round a tree the one most to the side of whoever chops it: a log doesn't fly past their face. */
function aside<C extends { x: number; z: number }>(cells: readonly C[], tree: Entity, by: Entity): C | undefined {
  const { x, z } = tree.transform!
  const [ax, az] = [by.transform!.x - x, by.transform!.z - z]
  const along = (c: C) => Math.abs((c.x + 0.5 - x) * ax + (c.z + 0.5 - z) * az) / Math.hypot(c.x + 0.5 - x, c.z + 0.5 - z)
  return cells.reduce<C | undefined>((best, c) => (best && along(best) <= along(c) ? best : c), undefined)
}
