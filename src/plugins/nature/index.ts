/**
 * Living nature: fruit and oak trees (shake for fruit, chop for wood, plant fruit or saplings — they
 * grow over days, a fruit a day up to three), sticks, rocks to hit for stone and iron, daily dig spots
 * with fossils. Trees change color with the seasons. Everything advances on `time:day`, including days
 * missed while away. Trees on an expedition's islet are the same entities at the islet's coordinates.
 */
import { definePlugin, z, type Entity, type InteractionContext, type Season, phrase, registerStrings, t as tr } from '@sdk'
import { Config } from './config'
import { SEASON_CANOPY, type TreeKind, TreeSchema } from './kinds'
import { liveDay, newTree, shake, stickDue, type GrowthRules, type TreeState } from './growth'
import { cellRandom, firstFruit, lookAt, pickWeighted, stickFalls } from './looks'
import { beforeDoors, feet, freeCellsAround } from './cells'
import { setupFelling } from './felling'
import { setupMornings } from './mornings'
import { treeMotion } from './motion'
import english from './nature.en.json'
import { type Planned, scatter } from './scatter'
import { treeSize } from './size'
import { setupWood } from './wood'

export type { TreeKind } from './kinds'

// English under the Russian text: trees, saplings and what lies on the ground
registerStrings('en', english)

/** Trees for other plugins (an islet grows its own). */
export interface Trees {
  /** The item a kind bears, if any. */
  fruitOf(kind: string): string | undefined
  /** Put a grown wild tree in a cell, with 0…3 fruit on it; it is saved like any other. `native`: can't be felled; `old`: nor can this, and it is far bigger. */
  grow(kind: string, at: { x: number; y: number; z: number }, opts?: { native?: boolean; old?: boolean }): Entity | null
}

declare module '@sdk' {
  interface Components {
    tree?: TreeState
    rock?: { hits: number; day: number }
    digSpot?: Record<string, never>
    /** What a felled tree leaves. */
    stump?: Record<string, never>
    /** Wood that lies there: a fallen log, driftwood. */
    log?: Record<string, never>
  }
  interface GameEvents {
    /** A blow of a shovel or an axe broke something off a rock (`at`: where it landed). */
    'nature:rock_hit': { actor: Entity; at: { x: number; y: number; z: number } }
  }
  interface Registries {
    'nature:trees': TreeKind
  }
  interface Services {
    'nature:trees': Trees
  }
}

export default definePlugin({
  id: 'nature',
  version: '0.1.0',
  description: 'Деревья с фруктами, камни, раскопки; рост по дням и сезоны',
  dependsOn: ['terrain', 'items'],
  optionalDependsOn: ['daily', 'energy'],

  setup(api) {
    const cfg = api.config.define(Config)
    // a tree's sizes at each stage of growth, worked out again only when the panel changes them
    let grown = treeSize(cfg.treeScale, cfg.shape, 2)
    let young = treeSize(cfg.treeScale, cfg.shape, 1)
    let old = treeSize(cfg.treeScale, cfg.shape, 2, cfg.planting.old)
    const size = (stage: number) => (stage === 1 ? young : grown)
    const sizeOf = (t: TreeState | undefined) => (t?.old ? old : size(t?.stage ?? 2))
    api.config.onChange(() => {
      grown = treeSize(cfg.treeScale, cfg.shape, 2)
      young = treeSize(cfg.treeScale, cfg.shape, 1)
      old = treeSize(cfg.treeScale, cfg.shape, 2, cfg.planting.old)
      refreshAll()
    })
    const rules = (): GrowthRules => ({ daysPerStage: cfg.daysPerStage, fruitDays: cfg.fruitDays, fruitMax: cfg.fruitMax, woodPerDay: cfg.woodPerDay })
    const kinds = api.createRegistry<TreeKind>('nature:trees', TreeSchema)
    const blocks = api.registry('blocks')
    const items = () => api.services.get('items:inventory')

    const obj = z.object({}).strict()
    api.components.define(
      'tree',
      z.object({
        kind: z.string(),
        stage: z.number().int(),
        fruit: z.number().int(),
        fruitDay: z.number(),
        growDay: z.number(),
        wood: z.number().int(),
        woodDay: z.number(),
        cuts: z.number().int().optional(),
        stickDay: z.number().optional(),
        native: z.boolean().optional(),
        old: z.boolean().optional(),
      }),
      // 2: trees of old age; those from before are none
      { version: 2, migrations: { 1: (was) => was } },
    )
    api.components.define('rock', z.object({ hits: z.number().int(), day: z.number() }))
    api.components.define('digSpot', obj)
    api.components.define('stump', obj)
    api.components.define('log', obj)

    // Trees and rocks carry a `blocker` component: the engine makes characters walk around them.
    const blocked = {
      has: (k: string) => {
        const [x, z] = k.split(',').map(Number)
        return !!api.world.blockerAt(x!, z!)
      },
    }
    api.hooks.tap('movement:round', (r, { x, z }) => {
      if (r) return r
      const e = api.world.blockerAt(x, z)
      return e?.tree || e?.stump ? sizeOf(e.tree).trunk : e?.rock ? cfg.girth.rock : r
    })
    const cellKey = (x: number, z: number) => `${x},${z}`
    /** On the home island (not an islet's tree). */
    const atHome = (e: { transform: { x: number; z: number } }) => !api.interiors.roomAt(e.transform.x, e.transform.z)
    const homeTrees = () => [...api.entities.query('tree', 'transform')].filter(atHome)

    const motion = treeMotion(api, cfg)

    // --- looks ------------------------------------------------------------------------------
    let seasonOverride: Season | undefined
    const updateTree = (e: Entity) => {
      const t = e.tree!
      const at = e.transform
      const kind = kinds.get(t.kind)
      const season = seasonOverride ?? api.time.season
      const palette = { ...SEASON_CANOPY[season], ...kind?.seasons?.[season] }
      const fruit = kind?.fruitModel ?? 'nature:none'
      const show = (n: number) => (t.fruit >= n ? fruit : 'nature:none')
      e.model =
        t.stage === 0
          ? { shape: 'rig', ref: 'nature:sapling', size: [1, 1, 1], color: '#ccc', anchor: 'bottom', palette, instanced: true }
          : {
              shape: 'rig',
              ref: (t.old && kind?.aged?.look) || (at && kind && lookAt(kind.looks, Math.floor(at.x), Math.floor(at.z))) || 'nature:tree',
              size: [1, 1, 1],
              color: '#ccc',
              anchor: 'bottom',
              scale: sizeOf(t).scale,
              palette,
              // all trees in a few draw calls (a shaken one sways in its batch: api.render.views.tilt)
              instanced: true,
              parts: { fruitA: show(1), fruitB: show(2), fruitC: show(3) },
            }
      if (t.stage > 0 && e.blobShadow) e.blobShadow.radius = sizeOf(t).shade
      e.name = kind ? (t.old && kind.aged ? kind.aged.name : t.stage < 2 ? phrase(() => tr('{name} (молодое)', { name: tr(kind.name) })) : kind.name) : 'Дерево'
      api.render.views.refresh(e)
    }
    /** A stump is as big as the tree was. */
    const updateStump = (e: Entity) => {
      if (!e.model) return
      e.model.scale = cfg.treeScale
      if (e.blobShadow) e.blobShadow.radius = size(2).stumpShade
      api.render.views.refresh(e)
    }
    const refreshAll = () => {
      for (const e of api.entities.query('tree')) updateTree(e)
      for (const e of api.entities.query('stump')) updateStump(e)
    }
    api.events.on('time:season', () => {
      seasonOverride = undefined
      refreshAll()
    })
    api.events.on('seasons:cover', ({ season }) => {
      if (season !== seasonOverride) {
        seasonOverride = season
        refreshAll()
      }
    })
    api.events.on('plugin:loaded', ({ id }) => id === api.id && refreshAll())

    // --- things coming down from a tree ---------------------------------------------------------
    // They lie where they land from the start (saved, picked up there); only their picture falls.
    /** Where a tree's fruit hang (blocks from its foot, as it is turned). */
    const hangs = (e: Entity): Array<{ x: number; y: number; z: number }> => {
      const m = e.model
      const s = m?.scale ?? cfg.treeScale
      const c = Math.cos(e.transform!.rotY)
      const n = Math.sin(e.transform!.rotY)
      const parts =
        (m?.ref &&
          api
            .registry('rigs')
            .get(m.ref)
            ?.parts.filter((p) => p.name.startsWith('fruit'))) ||
        []
      // (a fruit hangs by its top, and lies on its bottom)
      return parts.map(({ at: [x, y, z], pivot }) => ({ x: (c * x + n * z) * s, y: (y - pivot[1]) * s, z: (c * z - n * x) * s }))
    }
    /** `count` things from a tree into the cells round it, one after another; with no room there, to `by`'s feet. */
    const bringDown = (tree: Entity, item: string, count: number, by: Entity, sound: string): Entity[] => {
      const cells = freeCellsAround(api, tree, blocked, count)
      const places = hangs(tree)
      const t = tree.transform!
      const out: Entity[] = []
      for (let i = 0; i < count; i++) {
        // hemmed in: the rest lands together, or at your feet
        const at = cells.length ? cells[i % cells.length]! : feet(by)
        const e = items().spawnDrop(item, 1, at.x + 0.5, at.y, at.z + 0.5)
        const h = places[i % Math.max(1, places.length)]
        if (h) {
          const { seconds, bounce, squash, hung, roll, gap } = cfg.fall
          const land = () => api.audio.play(sound, { at: e.transform! })
          items().toss(e, { x: t.x + h.x, y: t.y + h.y, z: t.z + h.z }, { seconds, bounce, squash, size: hung, roll, arc: 0, delay: i * gap, land })
        }
        out.push(e)
      }
      return out
    }

    /** A chip springs out of a trunk or a stone from this high on it (blocks). */
    const outOf = (e: Entity, high: number) => ({ x: e.transform!.x, y: e.transform!.y + high, z: e.transform!.z })

    /** Kinds that grow by themselves and bear nothing. */
    const wildKinds = () => kinds.all().filter((k) => !k.fruitItem && k.weight > 0)

    // --- world generation ---------------------------------------------------------------------
    let planned: Planned = { trees: [], wood: [], rocks: [] }
    api.registry('worldgen').register({
      id: 'nature:scatter',
      order: 510,
      description: 'Groves of trees on grass, rocks near cliffs',
      run: (ctx) => {
        planned = scatter(ctx, cfg, {
          kinds: kinds.all(),
          grows: (block) => blocks.isTagged(block, '#core:grassland'),
          sand: (block) => blocks.isTagged(block, '#core:beach'),
          edge: api.engineConfig.placement.edge,
          zones: api.services.find('terrain:zones') ?? null,
        })
      },
    })

    const despawnAll = () => {
      for (const c of ['tree', 'rock', 'digSpot', 'stump', 'log'] as const)
        for (const e of [...api.entities.query(c, 'transform')]) if (atHome(e)) api.entities.despawn(e)
    }
    const trees: Trees = {
      fruitOf: (id) => kinds.get(id)?.fruitItem,
      grow(id, at, opts) {
        const kind = kinds.get(id)
        if (!kind) return null
        const fruit = kind.fruitItem ? firstFruit(api.world.seed, at.x, at.z, cfg.fruitMax) : 0
        const e = api.entities.spawn('nature:tree', {
          transform: { x: at.x + 0.5, y: at.y, z: at.z + 0.5, rotY: Math.floor(cellRandom(at.x, at.z, 2) * 4) * (Math.PI / 2) },
          tree: { ...newTree(id, api.time.dayIndex, 2, fruit, rules()), ...(opts?.native ? { native: true } : {}), ...(opts?.old ? { old: true } : {}) },
        })
        updateTree(e)
        return e
      },
    }
    api.services.provide('nature:trees', trees)
    const wood = setupWood(api, cfg, { size: () => size(2), blocked })
    const spawnPlanned = () => {
      const today = api.time.dayIndex
      // The plan knows the land; what stands on it by now (buildings, the player) it doesn't. Heights
      // come from the actual world (a loaded island may differ from a fresh generation).
      const inTheWay = beforeDoors(api, cfg.planting.offDoors)
      const ground = (x: number, z: number, shore = false) => (inTheWay(x, z) ? null : api.placement.fits(x, z, { ground: ['#core:grassland'], shore }))
      for (const p of planned.trees) {
        const y = ground(p.x, p.z, p.shore)
        if (y !== null) trees.grow(p.kind, { x: p.x, y, z: p.z }, p)
      }
      wood.lay(planned.wood)
      for (const p of planned.rocks) {
        const y = ground(p.x, p.z)
        if (y === null) continue
        api.entities.spawn('nature:rock', { transform: { x: p.x + 0.5, y, z: p.z + 0.5, rotY: api.random() * Math.PI * 2 }, rock: { hits: 0, day: today } })
      }
      spawnDigSpots()
    }

    const { spawnDigSpots, dropSticks, littered, stickLook } = setupMornings(api, cfg, { homeTrees, blocked })
    /** A new day on the island: dig spots and sticks, once per date — once you're back, if it came while you were away from it. */
    let morningDue = false
    const morning = () => {
      morningDue = !!api.interiors.current
      if (morningDue || !api.time.claim(`nature:dig:${api.time.dayIndex}`)) return
      spawnDigSpots()
      dropSticks()
    }
    api.events.on('interior:changed', ({ id }) => id === null && morningDue && morning())

    // version 1 knew one wild kind only (the first one): some of its trees become the others
    let oneKind = false
    api.save.register<{ seeded: boolean; oneKind?: boolean; morningDue?: boolean }>({
      version: 2,
      save: () => ({ seeded: true, ...(morningDue ? { morningDue } : {}) }),
      load: (d) => {
        oneKind = !!d.oneKind
        morningDue = !!d.morningDue
      },
      migrations: { 1: (d) => ({ ...(d as { seeded: boolean }), oneKind: true }) },
    })
    const mixWild = () => {
      const wild = wildKinds()
      for (const e of api.entities.query('tree', 'transform')) {
        if (e.tree.kind !== wild[0]?.id) continue
        const x = Math.floor(e.transform.x)
        const z = Math.floor(e.transform.z)
        e.tree.kind = pickWeighted(wild, cellRandom(x, z, 1))!.id
        updateTree(e)
      }
    }
    let live = false
    api.events.on('session:started', () => {
      live = true
      // trees and stumps are saved as they were drawn: an island from before trees grew takes today's size
      refreshAll()
      if (oneKind) mixWild()
      oneKind = false
      // New island, or an older save from before this plugin existed: plant it now.
      if (!api.save.hasData && ![...api.entities.query('tree')].length) {
        spawnPlanned()
        dropSticks()
      }
    })
    api.events.on('world:generated', () => {
      if (!live) return // first generation of a session: handled on session:started
      despawnAll()
      spawnPlanned()
      dropSticks()
    })

    // --- days ----------------------------------------------------------------------------------
    api.events.on('time:day', ({ dayIndex, catchUp }) => {
      for (const e of api.entities.query('tree')) {
        const kind = kinds.get(e.tree.kind)
        if (liveDay(e.tree, dayIndex, !!kind?.fruitItem, rules())) updateTree(e)
      }
      // rocks and dig spots refill once per date: going back to a day already lived pays nothing twice
      for (const e of api.entities.query('rock')) {
        if (dayIndex <= e.rock.day) continue
        e.rock.hits = 0
        e.rock.day = dayIndex
      }
      if (!catchUp) morning()
    })

    // --- interactions ----------------------------------------------------------------------------
    const interactions = api.registry('interactions')
    const isAxe = (held: string | null) => !!held && api.registry('items').isTagged(held, '#core:axes')
    const canopyColors = (e: Entity) => {
      const p = e.model?.palette ?? SEASON_CANOPY.summer
      return [p.l, p.h].filter(Boolean) as string[]
    }
    /** Is there snow about the tree (and so on its crown)? Looked for out from under it, on four sides. */
    const snowy = (e: Entity, x: number, z: number) => {
      const r = sizeOf(e.tree).snowReach
      const d = Math.max(
        api.render.ground.snowDepth(x + r, z),
        api.render.ground.snowDepth(x - r, z),
        api.render.ground.snowDepth(x, z + r),
        api.render.ground.snowDepth(x, z - r),
      )
      return d > cfg.snow.deep
    }
    /** The snow on its crown comes down, if there is any left on it. */
    const snowOff = (e: Entity) => {
      const t = e.transform!
      if (snowy(e, t.x, t.z) && api.render.weather.shedSnow(t.x, t.z, cfg.snow.crown))
        api.fx.burst('nature:snowfall', { x: t.x, y: t.y + sizeOf(e.tree).snowHeight, z: t.z })
    }
    const leaves = (e: Entity, amount = 1) => {
      const t = e.transform!
      const s = sizeOf(e.tree)
      const colors = canopyColors(e)
      api.fx.burst('nature:leaves', { x: t.x, y: t.y + s.boughs, z: t.z }, { color: colors[Math.floor(Math.random() * colors.length)], amount })
    }

    interactions.register({
      id: 'nature:shake',
      tags: ['core:tree_shakes'],
      entity: 'tree',
      priority: 30,
      anim: 'none',
      label: (ctx) => (ctx.target!.tree!.stage < 2 ? tr('Подрастает…') : tr('Потрясти')),
      when: (ctx) => !isAxe(ctx.held) && !(ctx.target!.tree!.stage < 2 && api.registry('items').isTagged(ctx.held ?? '', '#core:shovels')),
      run: (ctx) => {
        const e = ctx.target!
        if (e.tree!.stage < 2) return false
        motion.sway(e, ctx.actor)
        api.audio.play('nature:rustle', { at: e.transform })
        snowOff(e)
        leaves(e)
        const kind = kinds.get(e.tree!.kind)
        const n = shake(e.tree!, api.time.dayIndex, rules())
        if (n && kind?.fruitItem) {
          bringDown(e, kind.fruitItem, n, ctx.actor, 'nature:fruit_drop')
          updateTree(e)
        }
        if (kind?.stick) shakeStick(e, kind.stick.chance, ctx.actor)
      },
    })
    /** A stick may come down with the leaves: not onto a littered island, nor where there's no room for it. */
    const shakeStick = (e: Entity, chance: number, by: Entity) => {
      const x = Math.floor(e.transform!.x)
      const z = Math.floor(e.transform!.z)
      if (littered() || !freeCellsAround(api, e, blocked, 1).length || !stickDue(e.tree!, api.time.dayIndex)) return
      if (!stickFalls(api.world.seed, api.time.dayIndex, x, z, chance)) return
      for (const s of bringDown(e, cfg.sticks.item, 1, by, 'core:drop')) stickLook(s, cellRandom(x, z, api.time.dayIndex))
    }
    setupFelling(api, cfg, {
      size: () => size(2),
      rules,
      fruitOf: (e) => kinds.get(e.tree!.kind)?.fruitItem,
      blocked,
      motion,
      leaves,
      colors: canopyColors,
      snowOff,
      bringDown,
      updateTree,
      updateStump,
    })
    interactions.register({
      id: 'nature:dig_up',
      tool: '#core:shovels',
      entity: 'tree',
      priority: 40,
      label: 'Выкопать',
      when: (ctx) => ctx.target!.tree!.stage < 2,
      sound: 'core:dig',
      particles: 'core:clods',
      run: (ctx) => {
        const e = ctx.target!
        const sapling = kinds.get(e.tree!.kind)?.sapling
        api.entities.despawn(e)
        if (sapling && items().add(ctx.actor, sapling, 1) > 0) {
          items().spawnDrop(sapling, 1, ctx.x + 0.5, ctx.y + 1, ctx.z + 0.5)
        }
      },
    })

    const canPlantAt = (ctx: InteractionContext) => {
      if (ctx.entities.length || ctx.y < 0 || api.hooks.run('place:blocked', false, { x: ctx.x, y: ctx.y + 1, z: ctx.z })) return false
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (blocked.has(cellKey(ctx.x + dx, ctx.z + dz))) return false
      return api.world.getBlock(ctx.x, ctx.y + 1, ctx.z) === api.world.AIR
    }
    const plant = (ctx: InteractionContext, kindId: string) => {
      const kind = kinds.get(kindId)
      if (items().remove(ctx.actor, ctx.held!, 1) !== 1) return false
      const e = api.entities.spawn('nature:tree', {
        transform: { x: ctx.x + 0.5, y: ctx.y + 1, z: ctx.z + 0.5, rotY: 0 },
        tree: newTree(kindId, api.time.dayIndex, 0, 0, rules()),
      })
      updateTree(e)
      api.ui.toast(tr('Посажено: {v}. Подрастёт через пару дней.', { v: tr(kind?.name ?? 'дерево') }))
    }
    interactions.register({
      id: 'nature:plant_fruit',
      tool: '#core:fruits',
      block: '#core:flora_soil',
      priority: 10,
      label: 'Посадить',
      sound: 'core:dig',
      particles: 'core:clods',
      particleColor: 'block',
      when: (ctx) => canPlantAt(ctx) && !!kinds.all().find((k) => k.fruitItem === ctx.held),
      run: (ctx) => plant(ctx, kinds.all().find((k) => k.fruitItem === ctx.held)!.id),
    })
    interactions.register({
      id: 'nature:plant_sapling',
      tool: '#nature:saplings',
      block: '#core:flora_soil',
      priority: 10,
      label: 'Посадить',
      sound: 'core:dig',
      particles: 'core:clods',
      particleColor: 'block',
      when: (ctx) => canPlantAt(ctx) && !!kinds.all().find((k) => k.sapling === ctx.held),
      run: (ctx) => plant(ctx, kinds.all().find((k) => k.sapling === ctx.held)!.id),
    })

    interactions.register({
      id: 'nature:hit_rock',
      tool: '#nature:rock_tools',
      entity: 'rock',
      priority: 40,
      label: 'Ударить',
      sound: 'nature:rock_hit',
      particles: 'nature:rock_chips',
      run: (ctx) => {
        const rock = ctx.target!.rock!
        if (rock.day < api.time.dayIndex) {
          rock.hits = 0
          rock.day = api.time.dayIndex
        }
        if (rock.hits >= cfg.rockHitsPerDay) {
          api.ui.toast(tr('Камень на сегодня всё. Приходите завтра!'))
          return
        }
        rock.hits++
        const cell = freeCellsAround(api, ctx.target!, blocked, 1, ctx.actor)[0] ?? feet(ctx.actor)
        api.events.emit('nature:rock_hit', { actor: ctx.actor, at: { x: cell.x + 0.5, y: cell.y, z: cell.z + 0.5 } })
        const piece = items().spawnDrop(api.random() < cfg.ironChance ? 'nature:iron' : 'core:stone', 1, cell.x + 0.5, cell.y, cell.z + 0.5)
        items().toss(piece, outOf(ctx.target!, cfg.spring.rock))
      },
    })

    interactions.register({
      id: 'nature:dig_spot',
      tags: ['core:digs'],
      tool: '#core:diggers',
      entity: 'digSpot',
      priority: 60,
      label: 'Раскопать',
      sound: 'core:dig',
      particles: 'core:clods',
      particleColor: 'block',
      run: (ctx) => {
        api.entities.despawn(ctx.target!)
        const id = api.random() < cfg.fossilChance ? 'nature:fossil' : 'nature:iron'
        items().toss(
          items().spawnDrop(id, 1, ctx.x + 0.5, ctx.y + 1, ctx.z + 0.5),
          { x: ctx.x + 0.5, y: ctx.y + cfg.spring.hole, z: ctx.z + 0.5 },
          { arc: cfg.spring.dug },
        )
        api.fx.burst('core:sparkle', { x: ctx.x + 0.5, y: ctx.y + 1.3, z: ctx.z + 0.5 })
      },
    })

    // Morning note: dig spots and ripe fruit.
    api.findRegistry('daily:sections')?.register({
      id: 'nature:today',
      order: 30,
      line: () => {
        const spots = [...api.entities.query('digSpot')].length
        const fruit = homeTrees().filter((e) => e.tree.fruit > 0).length
        if (!spots && !fruit) return null
        const parts = [spots && tr('мест раскопок: {spots}', { spots }), fruit && tr('деревьев с фруктами: {fruit}', { fruit })].filter(Boolean) as string[]
        const text = parts.join(', ')
        return { icon: 'pickaxe', text: text[0]!.toUpperCase() + text.slice(1) + '.' }
      },
    })

    api.commands.register({
      name: 'trees',
      description: tr('Деревья острова: сколько, каких, с фруктами'),
      run: () => {
        const by = new Map<string, { n: number; fruit: number; young: number }>()
        for (const e of homeTrees()) {
          const s = by.get(e.tree.kind) ?? { n: 0, fruit: 0, young: 0 }
          s.n++
          s.fruit += e.tree.fruit
          if (e.tree.stage < 2) s.young++
          by.set(e.tree.kind, s)
        }
        return (
          [...by]
            .map(([k, s]) =>
              tr('{v} {n} (молодых {young}), фруктов {fruit}', { v: (kinds.get(k)?.name ?? k).padEnd(10), n: s.n, young: s.young, fruit: s.fruit }),
            )
            .join('\n') || tr('деревьев нет')
        )
      },
    })
  },
})
